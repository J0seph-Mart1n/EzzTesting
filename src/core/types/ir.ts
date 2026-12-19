export type ActionType =
  | 'navigate'
  | 'click'
  | 'dblclick'
  | 'fill'
  | 'select'
  | 'check'
  | 'uncheck'
  | 'press'
  | 'assertVisible'
  | 'assertText'
  | 'assertValue';

export type LocatorStrategy = 'xpath' | 'css' | 'aria';

export interface LocatorBundle {
  xpath: string;
  css: string;
  aria?: string;
  inShadowDom: boolean;
  shadowWarning?: string;
  frameXPaths: string[]; // Outer-to-inner iframe XPaths; empty if top-level document
}

export interface RecordedStep {
  id: string;
  timestamp: number;
  type: ActionType;
  url?: string;
  value?: string;
  key?: string;
  isSensitive?: boolean; // True for input[type="password"] -> emits env var placeholder
  locators?: LocatorBundle;
  preferredStrategy?: LocatorStrategy;
}

export type TargetFramework =
  | 'playwright-ts'
  | 'playwright-py'
  | 'selenium-py'
  | 'selenium-java'
  | 'robot-browser'
  | 'robot-selenium';

export type RecordingStatus = 'idle' | 'recording' | 'paused';

export interface SessionState {
  status: RecordingStatus;
  assertMode: boolean;
  activeTabId: number | null;
  targetUrl: string;
  steps: RecordedStep[];
}

export interface GeneratorOptions {
  testName: string;
}

export type GeneratorFn = (
  steps: readonly RecordedStep[],
  options: GeneratorOptions
) => string;

export const SENSITIVE_REDACTED_VALUE = '[REDACTED]';

export const DEFAULT_SESSION_STATE: SessionState = {
  status: 'idle',
  assertMode: false,
  activeTabId: null,
  targetUrl: '',
  steps: [],
};
