import type {
  RecordedStep,
  SessionState,
  TabNavigationHistory,
} from '../core/types/ir';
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

function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function createNavigateStep(url: string): RecordedStep {
  return {
    id: createId('nav'),
    timestamp: Date.now(),
    type: 'navigate',
    url,
  };
}

function createHistoryStep(type: 'goBack' | 'goForward' | 'reload', url?: string): RecordedStep {
  return {
    id: createId(type),
    timestamp: Date.now(),
    type,
    url,
  };
}

function createScreenshotStep(filename: string, url?: string): RecordedStep {
  return {
    id: createId('shot'),
    timestamp: Date.now(),
    type: 'screenshot',
    value: filename,
    url,
  };
}

function createSwitchWindowStep(
  windowIndex: number,
  url?: string,
  windowTitle?: string
): RecordedStep {
  return {
    id: createId('win'),
    timestamp: Date.now(),
    type: 'switchWindow',
    windowIndex,
    url,
    windowTitle,
  };
}

function createOpenNewTabStep(url: string, windowIndex: number): RecordedStep {
  return {
    id: createId('newtab'),
    timestamp: Date.now(),
    type: 'openNewTab',
    url,
    windowIndex,
  };
}

function createCloseWindowStep(windowIndex: number): RecordedStep {
  return {
    id: createId('close'),
    timestamp: Date.now(),
    type: 'closeWindow',
    windowIndex,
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

function pushTabHistory(
  histories: Record<string, TabNavigationHistory>,
  tabId: number,
  url: string
): Record<string, TabNavigationHistory> {
  const key = String(tabId);
  const existing = histories[key];
  if (!existing || existing.urls.length === 0) {
    return { ...histories, [key]: { urls: [url], index: 0 } };
  }
  if (existing.urls[existing.index] === url) {
    return histories;
  }
  const truncated = existing.urls.slice(0, existing.index + 1);
  truncated.push(url);
  return {
    ...histories,
    [key]: { urls: truncated, index: truncated.length - 1 },
  };
}

function resolveBackForward(
  histories: Record<string, TabNavigationHistory>,
  tabId: number,
  targetUrl: string
): {
  type: 'goBack' | 'goForward';
  nextHistories: Record<string, TabNavigationHistory>;
} {
  const key = String(tabId);
  const existing = histories[key];

  if (!existing || existing.urls.length === 0) {
    return {
      type: 'goBack',
      nextHistories: { ...histories, [key]: { urls: [targetUrl], index: 0 } },
    };
  }

  // Immediate neighbor checks first (most common: 1 step Back or 1 step Forward)
  if (existing.index > 0 && existing.urls[existing.index - 1] === targetUrl) {
    return {
      type: 'goBack',
      nextHistories: {
        ...histories,
        [key]: { urls: existing.urls, index: existing.index - 1 },
      },
    };
  }
  if (
    existing.index + 1 < existing.urls.length &&
    existing.urls[existing.index + 1] === targetUrl
  ) {
    return {
      type: 'goForward',
      nextHistories: {
        ...histories,
        [key]: { urls: existing.urls, index: existing.index + 1 },
      },
    };
  }

  // Search earlier entries (multi-step back)
  for (let i = existing.index - 2; i >= 0; i -= 1) {
    if (existing.urls[i] === targetUrl) {
      return {
        type: 'goBack',
        nextHistories: { ...histories, [key]: { urls: existing.urls, index: i } },
      };
    }
  }

  // Search later entries (multi-step forward)
  for (let i = existing.index + 2; i < existing.urls.length; i += 1) {
    if (existing.urls[i] === targetUrl) {
      return {
        type: 'goForward',
        nextHistories: { ...histories, [key]: { urls: existing.urls, index: i } },
      };
    }
  }

  // Pre-recording page reached by pressing Back
  const prepended = [targetUrl, ...existing.urls];
  return {
    type: 'goBack',
    nextHistories: { ...histories, [key]: { urls: prepended, index: 0 } },
  };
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

async function stopOtherTrackedTabs(
  trackedTabIds: readonly number[],
  activeTabId: number | null
): Promise<void> {
  for (const id of trackedTabIds) {
    if (id !== activeTabId) {
      await sendToTabFrames(id, { type: 'FLUSH_AND_STOP' });
    }
  }
}

async function getActiveTab(): Promise<chrome.tabs.Tab | null> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab ?? null;
}

/**
 * Switches active recording ONLY between tabs that belong to this recording session
 * (`trackedTabIds`). Unrelated manual Chrome tabs (like clicking `+` New Tab / Ctrl+T)
 * are intentionally ignored so they never inject bogus `switchWindow` steps.
 */
async function activateTrackedTabDuringRecording(tabId: number): Promise<void> {
  const current = await getSessionState();
  if (current.status !== 'recording') {
    return;
  }
  if (current.activeTabId === tabId) {
    return;
  }
  if (!current.trackedTabIds.includes(tabId)) {
    return;
  }

  let tab: chrome.tabs.Tab | null = null;
  try {
    tab = await chrome.tabs.get(tabId);
  } catch {
    return;
  }

  const tabUrl = tab.pendingUrl ?? tab.url;

  if (current.activeTabId !== null) {
    await sendToTabFrames(current.activeTabId, { type: 'FLUSH_AND_STOP' });
  }

  const nextState = await updateSessionState((prev) => {
    if (prev.status !== 'recording' || prev.activeTabId === tabId) {
      return prev;
    }
    const windowIndex = prev.trackedTabIds.indexOf(tabId);
    if (windowIndex === -1) {
      return prev;
    }

    const switchStep = createSwitchWindowStep(
      windowIndex,
      isRecordableUrl(tabUrl) ? tabUrl : undefined,
      tab?.title || undefined
    );

    const nextHistories = isRecordableUrl(tabUrl)
      ? pushTabHistory(prev.tabHistories, tabId, tabUrl)
      : prev.tabHistories;

    return {
      ...prev,
      activeTabId: tabId,
      tabHistories: nextHistories,
      targetUrl: isRecordableUrl(tabUrl) ? tabUrl : prev.targetUrl,
      steps: appendAndOptimizeStep(prev.steps, switchStep),
    };
  });

  await broadcastState(nextState);
  await ensureContentScriptInjected(tabId);
  await syncTabRecorder(tabId, nextState);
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
        trackedTabIds: tabId !== null ? [tabId] : [],
        tabHistories:
          tabId !== null ? { [String(tabId)]: { urls: [normalizedUrl], index: 0 } } : {},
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
          trackedTabIds: tabId !== null ? [tabId] : [],
          tabHistories:
            tabId !== null && isRecordableUrl(tabUrl)
              ? { [String(tabId)]: { urls: [tabUrl], index: 0 } }
              : {},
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
      await stopOtherTrackedTabs(nextState.trackedTabIds, null);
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
        trackedTabIds:
          tabId !== null && !prev.trackedTabIds.includes(tabId)
            ? [...prev.trackedTabIds, tabId]
            : prev.trackedTabIds,
      }));
      await broadcastState(nextState);
      await syncTabRecorder(tabId, nextState);
      return { ok: true, state: nextState };
    }

    case 'STOP_RECORDING': {
      const current = await getSessionState();
      const tabsToStop = new Set<number>(current.trackedTabIds);
      if (current.activeTabId !== null) {
        tabsToStop.add(current.activeTabId);
      }
      for (const tabId of tabsToStop) {
        await sendToTabFrames(tabId, { type: 'FLUSH_AND_STOP' });
      }

      const nextState = await updateSessionState((prev) => ({
        ...prev,
        status: 'idle',
        assertMode: false,
        trackedTabIds: [],
        tabHistories: {},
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

    case 'ADD_SCREENSHOT_STEP': {
      const activeTab = await getActiveTab();
      const tabUrl = isRecordableUrl(activeTab?.url) ? activeTab.url : undefined;

      const nextState = await updateSessionState((prev) => {
        const shotCount = prev.steps.filter((s) => s.type === 'screenshot').length + 1;
        const rawName = message.name?.trim() || `screenshot_${shotCount}.png`;
        const filename = rawName.endsWith('.png') ? rawName : `${rawName}.png`;
        return {
          ...prev,
          steps: appendAndOptimizeStep(prev.steps, createScreenshotStep(filename, tabUrl)),
        };
      });
      await broadcastState(nextState);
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

  /**
   * Fires ONLY when a web page spawns a new tab or popup (e.g., <a target="_blank">, window.open).
   * Does NOT fire when the user manually clicks Chrome's `+` New Tab button (Ctrl+T).
   */
  chrome.webNavigation.onCreatedNavigationTarget.addListener((details) => {
    void (async () => {
      const state = await getSessionState();
      if (state.status !== 'recording') {
        return;
      }
      if (!state.trackedTabIds.includes(details.sourceTabId)) {
        return;
      }

      const newTabId = details.tabId;
      let isActive = true;
      try {
        const createdTab = await chrome.tabs.get(newTabId);
        isActive = Boolean(createdTab.active);
      } catch {
        // Tab may still be initializing
      }

      const targetUrl = isRecordableUrl(details.url) ? details.url : undefined;

      if (isActive && state.activeTabId !== null && state.activeTabId !== newTabId) {
        await sendToTabFrames(state.activeTabId, { type: 'FLUSH_AND_STOP' });
      }

      const nextState = await updateSessionState((prev) => {
        if (prev.status !== 'recording') {
          return prev;
        }
        const tracked = prev.trackedTabIds.includes(newTabId)
          ? prev.trackedTabIds
          : [...prev.trackedTabIds, newTabId];
        const nextHistories = targetUrl
          ? pushTabHistory(prev.tabHistories, newTabId, targetUrl)
          : prev.tabHistories;

        if (!isActive) {
          return { ...prev, trackedTabIds: tracked, tabHistories: nextHistories };
        }

        const windowIndex = tracked.indexOf(newTabId);
        return {
          ...prev,
          activeTabId: newTabId,
          trackedTabIds: tracked,
          tabHistories: nextHistories,
          targetUrl: targetUrl ?? prev.targetUrl,
          steps: appendAndOptimizeStep(
            prev.steps,
            createSwitchWindowStep(windowIndex, targetUrl)
          ),
        };
      });

      await broadcastState(nextState);
      if (isActive) {
        await stopOtherTrackedTabs(nextState.trackedTabIds, newTabId);
        await ensureContentScriptInjected(newTabId);
        await syncTabRecorder(newTabId, nextState);
      }
    })();
  });

  // Track switching between tabs that belong to this recorded session
  chrome.tabs.onActivated.addListener((activeInfo) => {
    void activateTrackedTabDuringRecording(activeInfo.tabId);
  });

  // Track switching focus between multiple browser windows containing tracked tabs
  if (typeof chrome !== 'undefined' && chrome.windows?.onFocusChanged) {
    chrome.windows.onFocusChanged.addListener((windowId) => {
      if (windowId === chrome.windows.WINDOW_ID_NONE) {
        return;
      }
      void (async () => {
        const state = await getSessionState();
        if (state.status !== 'recording') {
          return;
        }
        const [activeTab] = await chrome.tabs.query({ active: true, windowId });
        if (activeTab?.id !== undefined) {
          await activateTrackedTabDuringRecording(activeTab.id);
        }
      })();
    });
  }

  // Detect browser Refresh (Reload), Back, Forward, and manual New Tab URL navigation
  chrome.webNavigation.onCommitted.addListener((details) => {
    if (details.frameId !== 0) {
      return;
    }

    void (async () => {
      const state = await getSessionState();
      if (state.status !== 'recording') {
        return;
      }
      if (!isRecordableUrl(details.url)) {
        return;
      }

      // Case A: User manually opened a new Chrome tab (+ / Ctrl+T) and pasted/typed a URL into it
      if (!state.trackedTabIds.includes(details.tabId)) {
        let tab: chrome.tabs.Tab | null = null;
        try {
          tab = await chrome.tabs.get(details.tabId);
        } catch {
          return;
        }
        // Only adopt the new tab if it is the currently focused active tab (ignore background tab loads)
        if (!tab.active) {
          return;
        }

        if (state.activeTabId !== null && state.activeTabId !== details.tabId) {
          await sendToTabFrames(state.activeTabId, { type: 'FLUSH_AND_STOP' });
        }

        const adoptedState = await updateSessionState((prev) => {
          if (prev.status !== 'recording') {
            return prev;
          }
          if (prev.trackedTabIds.includes(details.tabId)) {
            return prev;
          }

          const tracked = [...prev.trackedTabIds, details.tabId];
          const windowIndex = tracked.length - 1;
          const nextStep =
            prev.steps.length === 0
              ? createNavigateStep(details.url)
              : createOpenNewTabStep(details.url, windowIndex);

          return {
            ...prev,
            activeTabId: details.tabId,
            trackedTabIds: tracked,
            tabHistories: pushTabHistory(prev.tabHistories, details.tabId, details.url),
            targetUrl: details.url,
            steps: appendAndOptimizeStep(prev.steps, nextStep),
          };
        });

        await broadcastState(adoptedState);
        await stopOtherTrackedTabs(adoptedState.trackedTabIds, details.tabId);
        await ensureContentScriptInjected(details.tabId);
        await syncTabRecorder(details.tabId, adoptedState);
        return;
      }

      // Case B: Navigation committed inside the active tracked tab
      if (state.activeTabId !== details.tabId) {
        return;
      }

      const qualifiers = details.transitionQualifiers ?? [];
      const isReload = details.transitionType === 'reload';
      const isBackForward = qualifiers.includes('forward_back');

      const latestState = await updateSessionState((prev) => {
        if (prev.status !== 'recording' || prev.activeTabId !== details.tabId) {
          return prev;
        }

        if (isReload) {
          return {
            ...prev,
            targetUrl: details.url,
            steps: appendAndOptimizeStep(prev.steps, createHistoryStep('reload', details.url)),
          };
        }

        if (isBackForward) {
          const { type, nextHistories } = resolveBackForward(
            prev.tabHistories,
            details.tabId,
            details.url
          );
          return {
            ...prev,
            tabHistories: nextHistories,
            targetUrl: details.url,
            steps: appendAndOptimizeStep(prev.steps, createHistoryStep(type, details.url)),
          };
        }

        return {
          ...prev,
          tabHistories: pushTabHistory(prev.tabHistories, details.tabId, details.url),
        };
      });

      await broadcastState(latestState);
    })();
  });

  // Full page load & reload hook: re-inject content script across all frames & record navigate if needed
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
          // Enrich a newly opened switchWindow step once its URL resolves
          const last = prev.steps[prev.steps.length - 1];
          if (last && last.type === 'switchWindow' && !last.url) {
            const enriched: RecordedStep = {
              ...last,
              url: tabUrl,
              windowTitle: tab.title || last.windowTitle,
            };
            return {
              ...prev,
              tabHistories: pushTabHistory(prev.tabHistories, tabId, tabUrl),
              targetUrl: tabUrl,
              steps: [...prev.steps.slice(0, -1), enriched],
            };
          }
          return {
            ...prev,
            tabHistories: pushTabHistory(prev.tabHistories, tabId, tabUrl),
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

  // SPA client-side routing hook (React Router, Vue Router, Angular Router, Next.js) including SPA Back/Forward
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

      const qualifiers = details.transitionQualifiers ?? [];
      const latestState = await updateSessionState((prev) => {
        if (prev.status !== 'recording' || prev.activeTabId !== details.tabId) {
          return prev;
        }

        const hist = prev.tabHistories[String(details.tabId)];
        const matchesBack =
          hist !== undefined && hist.index > 0 && hist.urls[hist.index - 1] === details.url;
        const matchesForward =
          hist !== undefined &&
          hist.index + 1 < hist.urls.length &&
          hist.urls[hist.index + 1] === details.url;

        if (qualifiers.includes('forward_back') || matchesBack || matchesForward) {
          const { type, nextHistories } = resolveBackForward(
            prev.tabHistories,
            details.tabId,
            details.url
          );
          return {
            ...prev,
            tabHistories: nextHistories,
            targetUrl: details.url,
            steps: appendAndOptimizeStep(prev.steps, createHistoryStep(type, details.url)),
          };
        }

        return {
          ...prev,
          tabHistories: pushTabHistory(prev.tabHistories, details.tabId, details.url),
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

  // Track closing a recorded tab/window; continue recording seamlessly if other tracked tabs remain
  chrome.tabs.onRemoved.addListener((tabId) => {
    void (async () => {
      const state = await getSessionState();
      const closedIndex = state.trackedTabIds.indexOf(tabId);
      if (closedIndex === -1 && state.activeTabId !== tabId) {
        return;
      }

      const nextState = await updateSessionState((prev) => {
        const idx = prev.trackedTabIds.indexOf(tabId);
        const remaining = prev.trackedTabIds.filter((id) => id !== tabId);
        const nextHistories = { ...prev.tabHistories };
        delete nextHistories[String(tabId)];

        if (remaining.length === 0) {
          return {
            ...prev,
            status: 'idle',
            assertMode: false,
            activeTabId: null,
            trackedTabIds: [],
            tabHistories: {},
          };
        }

        const nextActive =
          prev.activeTabId === tabId
            ? (remaining[remaining.length - 1] ?? null)
            : prev.activeTabId;

        const steps =
          prev.status === 'recording' && idx !== -1
            ? appendAndOptimizeStep(prev.steps, createCloseWindowStep(idx))
            : prev.steps;

        return {
          ...prev,
          activeTabId: nextActive,
          trackedTabIds: remaining,
          tabHistories: nextHistories,
          steps,
        };
      });

      await broadcastState(nextState);
      if (nextState.status === 'recording' && nextState.activeTabId !== null) {
        await ensureContentScriptInjected(nextState.activeTabId);
        await syncTabRecorder(nextState.activeTabId, nextState);
      }
    })();
  });
});
