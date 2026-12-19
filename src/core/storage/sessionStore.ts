import { DEFAULT_SESSION_STATE, type SessionState } from '../types/ir';

const STORAGE_KEY = 'ezztesting_session_state_v1';

type StorageAreaLike = chrome.storage.StorageArea;

function getStorageArea(): StorageAreaLike {
  if (typeof chrome !== 'undefined' && chrome.storage) {
    if (chrome.storage.session) {
      return chrome.storage.session;
    }
    if (chrome.storage.local) {
      return chrome.storage.local;
    }
  }
  throw new Error('Extension storage API is unavailable in this environment.');
}

function getStorageAreaName(): 'session' | 'local' {
  if (typeof chrome !== 'undefined' && chrome.storage?.session) {
    return 'session';
  }
  return 'local';
}

function normalizeState(raw: unknown): SessionState {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_SESSION_STATE, steps: [] };
  }
  const obj = raw as Partial<SessionState>;
  const rawTracked = Array.isArray(obj.trackedTabIds)
    ? obj.trackedTabIds.filter((id): id is number => typeof id === 'number')
    : [];
  const activeTabId = typeof obj.activeTabId === 'number' ? obj.activeTabId : null;
  const rawHistories =
    obj.tabHistories && typeof obj.tabHistories === 'object' ? obj.tabHistories : {};

  return {
    status:
      obj.status === 'recording' || obj.status === 'paused' || obj.status === 'idle'
        ? obj.status
        : 'idle',
    assertMode: Boolean(obj.assertMode),
    activeTabId,
    trackedTabIds:
      rawTracked.length > 0 ? rawTracked : activeTabId !== null ? [activeTabId] : [],
    tabHistories: rawHistories,
    targetUrl: typeof obj.targetUrl === 'string' ? obj.targetUrl : '',
    steps: Array.isArray(obj.steps) ? obj.steps : [],
  };
}

// Promise queue to serialize concurrent read-modify-write mutations within a single wake cycle.
// Does NOT cache state across operations—every operation reads fresh from chrome.storage.
let mutationQueue: Promise<unknown> = Promise.resolve();

export async function getSessionState(): Promise<SessionState> {
  const area = getStorageArea();
  const data = await area.get(STORAGE_KEY);
  return normalizeState(data[STORAGE_KEY]);
}

export async function saveSessionState(state: SessionState): Promise<SessionState> {
  const area = getStorageArea();
  const normalized = normalizeState(state);
  await area.set({ [STORAGE_KEY]: normalized });
  return normalized;
}

export function updateSessionState(
  updater: (prev: SessionState) => SessionState
): Promise<SessionState> {
  const run = async (): Promise<SessionState> => {
    const current = await getSessionState();
    const next = updater(current);
    return saveSessionState(next);
  };

  const nextPromise = mutationQueue.then(run, run);
  mutationQueue = nextPromise.then(
    () => undefined,
    () => undefined
  );
  return nextPromise;
}

export function subscribeSessionState(
  onChange: (state: SessionState) => void
): () => void {
  if (typeof chrome === 'undefined' || !chrome.storage?.onChanged) {
    return () => undefined;
  }

  const expectedArea = getStorageAreaName();
  const listener = (
    changes: Record<string, chrome.storage.StorageChange>,
    areaName: string
  ): void => {
    if (areaName !== expectedArea) {
      return;
    }
    const change = changes[STORAGE_KEY];
    if (change) {
      onChange(normalizeState(change.newValue));
    }
  };

  chrome.storage.onChanged.addListener(listener);
  return () => {
    chrome.storage.onChanged.removeListener(listener);
  };
}
