import type { RecordedStep, SessionState } from '../core/types/ir';
import type {
  BackgroundToContentMessage,
  BackgroundToSidePanelMessage,
  ContentToBackgroundMessage,
  RuntimeResponse,
  SidePanelToBackgroundMessage,
} from '../core/types/messages';
import {
  getSessionState,
  updateSessionState,
} from '../core/storage/sessionStore';
import { appendAndOptimizeStep } from '../core/recorder/stepOptimizer';

type IncomingMessage = SidePanelToBackgroundMessage | ContentToBackgroundMessage;

function createNavigateStep(url: string): RecordedStep {
  return {
    id:
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `nav_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    timestamp: Date.now(),
    type: 'navigate',
    url,
  };
}

function normalizeTargetUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    return '';
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return `https://${trimmed}`;
}

function isRecordableUrl(url: string | undefined): url is string {
  if (!url) {
    return false;
  }
  return /^https?:\/\//i.test(url);
}

async function broadcastState(state: SessionState): Promise<void> {
  const msg: BackgroundToSidePanelMessage = {
    type: 'STATE_UPDATED',
    state,
  };
  try {
    await chrome.runtime.sendMessage(msg);
  } catch {
    // Side Panel might not be currently open
  }
}

async function sendToTabFrames(
  tabId: number,
  message: BackgroundToContentMessage
): Promise<boolean> {
  try {
    await chrome.tabs.sendMessage(tabId, message);
    return true;
  } catch {
    return false;
  }
}

async function ensureContentScriptInjected(tabId: number): Promise<void> {
  try {
    const tab = await chrome.tabs.get(tabId);
    if (!isRecordableUrl(tab.url)) {
      return;
    }
    await chrome.scripting.executeScript({
      target: { tabId, allFrames: true },
      files: ['content-scripts/content.js'],
    });
  } catch {
    // Restricted pages (chrome://, edge://, about:, webstore) cannot be injected
  }
}

async function syncTabRecorder(tabId: number | null, state: SessionState): Promise<void> {
  if (tabId === null) {
    return;
  }
  const msg: BackgroundToContentMessage = {
    type: 'SYNC_RECORDER_STATE',
    status: state.status,
    assertMode: state.assertMode,
  };
  const delivered = await sendToTabFrames(tabId, msg);
  if (!delivered && state.status === 'recording') {
    await ensureContentScriptInjected(tabId);
    await sendToTabFrames(tabId, msg);
  }
}

async function getActiveTab(): Promise<chrome.tabs.Tab | null> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab ?? null;
}

async function handleIncomingMessage(
  message: IncomingMessage,
  sender: chrome.runtime.MessageSender
): Promise<RuntimeResponse> {
  switch (message.type) {
    case 'GET_STATE': {
      const state = await getSessionState();
      return { ok: true, state };
    }

    case 'OPEN_AND_RECORD': {
      const normalizedUrl = normalizeTargetUrl(message.url);
      if (!normalizedUrl) {
        return { ok: false, error: 'Please enter a valid target URL.' };
      }

      const activeTab = await getActiveTab();
      let targetTab: chrome.tabs.Tab | undefined;
      if (activeTab?.id !== undefined) {
        targetTab = await chrome.tabs.update(activeTab.id, { url: normalizedUrl, active: true });
      } else {
        targetTab = await chrome.tabs.create({ url: normalizedUrl, active: true });
      }

      const tabId = targetTab?.id ?? activeTab?.id ?? null;
      const nextState = await updateSessionState((prev) => ({
        ...prev,
        status: 'recording',
        assertMode: false,
        activeTabId: tabId,
        targetUrl: normalizedUrl,
        steps: appendAndOptimizeStep(prev.steps, createNavigateStep(normalizedUrl)),
      }));

      await broadcastState(nextState);
      if (tabId !== null) {
        await syncTabRecorder(tabId, nextState);
      }
      return { ok: true, state: nextState };
    }

    case 'START_RECORDING': {
      const activeTab = await getActiveTab();
      const tabId = activeTab?.id ?? null;
      const tabUrl = activeTab?.url;

      const nextState = await updateSessionState((prev) => {
        const steps = isRecordableUrl(tabUrl)
          ? appendAndOptimizeStep(prev.steps, createNavigateStep(tabUrl))
          : prev.steps;
        return {
          ...prev,
          status: 'recording',
          activeTabId: tabId,
          targetUrl: isRecordableUrl(tabUrl) ? tabUrl : prev.targetUrl,
          steps,
        };
      });

      await broadcastState(nextState);
      if (tabId !== null) {
        await ensureContentScriptInjected(tabId);
        await syncTabRecorder(tabId, nextState);
      }
      return { ok: true, state: nextState };
    }

    case 'PAUSE_RECORDING': {
      const nextState = await updateSessionState((prev) => ({
        ...prev,
        status: 'paused',
        assertMode: false,
      }));
      await broadcastState(nextState);
      await syncTabRecorder(nextState.activeTabId, nextState);
      return { ok: true, state: nextState };
    }

    case 'RESUME_RECORDING': {
      const current = await getSessionState();
      let tabId = current.activeTabId;
      if (tabId === null) {
        const activeTab = await getActiveTab();
        tabId = activeTab?.id ?? null;
      }

      const nextState = await updateSessionState((prev) => ({
        ...prev,
        status: 'recording',
        activeTabId: tabId,
      }));
      await broadcastState(nextState);
      await syncTabRecorder(tabId, nextState);
      return { ok: true, state: nextState };
    }

    case 'STOP_RECORDING': {
      const current = await getSessionState();
      // Flush pending debounced inputs in content script BEFORE flipping status to idle
      if (current.activeTabId !== null) {
        await sendToTabFrames(current.activeTabId, { type: 'FLUSH_AND_STOP' });
      }

      const nextState = await updateSessionState((prev) => ({
        ...prev,
        status: 'idle',
        assertMode: false,
      }));
      await broadcastState(nextState);
      return { ok: true, state: nextState };
    }

    case 'SET_ASSERT_MODE': {
      const nextState = await updateSessionState((prev) => ({
        ...prev,
        assertMode: prev.status === 'recording' ? message.enabled : false,
      }));
      await broadcastState(nextState);
      await syncTabRecorder(nextState.activeTabId, nextState);
      return { ok: true, state: nextState };
    }

    case 'CLEAR_STEPS': {
      const nextState = await updateSessionState((prev) => ({
        ...prev,
        steps: [],
      }));
      await broadcastState(nextState);
      return { ok: true, state: nextState };
    }

    case 'UPDATE_STEP': {
      const nextState = await updateSessionState((prev) => ({
        ...prev,
        steps: prev.steps.map((s) => (s.id === message.step.id ? message.step : s)),
      }));
      await broadcastState(nextState);
      return { ok: true, state: nextState };
    }

    case 'DELETE_STEP': {
      const nextState = await updateSessionState((prev) => ({
        ...prev,
        steps: prev.steps.filter((s) => s.id !== message.stepId),
      }));
      await broadcastState(nextState);
      return { ok: true, state: nextState };
    }

    case 'REORDER_STEPS': {
      const nextState = await updateSessionState((prev) => {
        const list = prev.steps.slice();
        if (
          message.fromIndex < 0 ||
          message.toIndex < 0 ||
          message.fromIndex >= list.length ||
          message.toIndex >= list.length ||
          message.fromIndex === message.toIndex
        ) {
          return prev;
        }
        const [moved] = list.splice(message.fromIndex, 1);
        if (moved) {
          list.splice(message.toIndex, 0, moved);
        }
        return { ...prev, steps: list };
      });
      await broadcastState(nextState);
      return { ok: true, state: nextState };
    }

    case 'RECORD_STEP': {
      const senderTabId = sender.tab?.id ?? null;
      const nextState = await updateSessionState((prev) => {
        if (prev.status !== 'recording') {
          return prev;
        }
        if (prev.activeTabId !== null && senderTabId !== null && prev.activeTabId !== senderTabId) {
          return prev;
        }
        return {
          ...prev,
          steps: appendAndOptimizeStep(prev.steps, message.step, message.meta),
        };
      });
      await broadcastState(nextState);
      return { ok: true, state: nextState };
    }

    case 'CONTENT_READY': {
      const senderTabId = sender.tab?.id ?? null;
      const state = await getSessionState();
      if (senderTabId !== null && senderTabId === state.activeTabId && state.status === 'recording') {
        const syncMsg: BackgroundToContentMessage = {
          type: 'SYNC_RECORDER_STATE',
          status: state.status,
          assertMode: state.assertMode,
        };
        if (typeof sender.frameId === 'number') {
          chrome.tabs.sendMessage(senderTabId, syncMsg, { frameId: sender.frameId }).catch(() => {
            // Frame may have navigated away
          });
        } else {
          await sendToTabFrames(senderTabId, syncMsg);
        }
      }
      return { ok: true, state };
    }
  }
}

export default defineBackground(() => {
  // Open Side Panel immediately when clicking the extension icon (Chrome/Edge/Brave)
  if (typeof chrome !== 'undefined' && chrome.sidePanel?.setPanelBehavior) {
    chrome.sidePanel
      .setPanelBehavior({ openPanelOnActionClick: true })
      .catch(() => {
        // Ignore on browsers that do not implement sidePanel
      });
  }

  // Firefox fallback for opening sidebar_action on extension icon click
  if (typeof chrome !== 'undefined' && chrome.action?.onClicked) {
    chrome.action.onClicked.addListener(() => {
      const browserGlobal = globalThis as unknown as {
        browser?: { sidebarAction?: { open?: () => Promise<void> } };
      };
      browserGlobal.browser?.sidebarAction?.open?.().catch(() => undefined);
    });
  }

  chrome.runtime.onMessage.addListener(
    (
      rawMessage: unknown,
      sender: chrome.runtime.MessageSender,
      sendResponse: (response: RuntimeResponse) => void
    ) => {
      if (!rawMessage || typeof rawMessage !== 'object' || !('type' in rawMessage)) {
        return false;
      }

      const msg = rawMessage as IncomingMessage;
      // Ignore outbound STATE_UPDATED broadcasts meant for Side Panel
      if ((msg as { type: string }).type === 'STATE_UPDATED') {
        return false;
      }

      handleIncomingMessage(msg, sender)
        .then((res) => sendResponse(res))
        .catch((err: unknown) => {
          const message = err instanceof Error ? err.message : 'Unknown background error';
          sendResponse({ ok: false, error: message });
        });

      return true;
    }
  );

  // Full page load & reload hook: re-inject content script across all frames & record navigate step
  chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    if (changeInfo.status !== 'complete') {
      return;
    }

    void (async () => {
      const state = await getSessionState();
      if (state.status !== 'recording' || state.activeTabId !== tabId) {
        return;
      }

      let latestState = state;
      const tabUrl = tab.url;
      if (isRecordableUrl(tabUrl)) {
        latestState = await updateSessionState((prev) => {
          if (prev.status !== 'recording' || prev.activeTabId !== tabId) {
            return prev;
          }
          return {
            ...prev,
            targetUrl: tabUrl,
            steps: appendAndOptimizeStep(prev.steps, createNavigateStep(tabUrl)),
          };
        });
        await broadcastState(latestState);
      }

      await ensureContentScriptInjected(tabId);
      await syncTabRecorder(tabId, latestState);
    })();
  });

  // SPA client-side routing hook (React Router, Vue Router, Angular Router, Next.js)
  chrome.webNavigation.onHistoryStateUpdated.addListener((details) => {
    if (details.frameId !== 0) {
      return;
    }

    void (async () => {
      const state = await getSessionState();
      if (state.status !== 'recording' || state.activeTabId !== details.tabId) {
        return;
      }
      if (!isRecordableUrl(details.url)) {
        return;
      }

      const latestState = await updateSessionState((prev) => {
        if (prev.status !== 'recording' || prev.activeTabId !== details.tabId) {
          return prev;
        }
        return {
          ...prev,
          targetUrl: details.url,
          steps: appendAndOptimizeStep(prev.steps, createNavigateStep(details.url)),
        };
      });

      await broadcastState(latestState);
      await syncTabRecorder(details.tabId, latestState);
    })();
  });

  // Sync dynamically loaded iframes during active recording
  chrome.webNavigation.onCompleted.addListener((details) => {
    if (details.frameId === 0) {
      return;
    }

    void (async () => {
      const state = await getSessionState();
      if (state.status !== 'recording' || state.activeTabId !== details.tabId) {
        return;
      }
      await ensureContentScriptInjected(details.tabId);
      await syncTabRecorder(details.tabId, state);
    })();
  });

  // Clean up if the recorded tab is closed
  chrome.tabs.onRemoved.addListener((tabId) => {
    void (async () => {
      const state = await getSessionState();
      if (state.activeTabId !== tabId) {
        return;
      }
      const nextState = await updateSessionState((prev) => ({
        ...prev,
        status: 'idle',
        assertMode: false,
        activeTabId: null,
      }));
      await broadcastState(nextState);
    })();
  });
});
