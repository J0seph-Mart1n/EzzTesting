import type { RecordedStep, RecordingStatus, SessionState } from './ir';

export interface StepCaptureMeta {
  isLabelClick?: boolean;
  labelFor?: string;
  targetTag?: string;
  targetId?: string;
}

export type SidePanelToBackgroundMessage =
  | { type: 'GET_STATE' }
  | { type: 'OPEN_AND_RECORD'; url: string }
  | { type: 'START_RECORDING' }
  | { type: 'PAUSE_RECORDING' }
  | { type: 'RESUME_RECORDING' }
  | { type: 'STOP_RECORDING' }
  | { type: 'SET_ASSERT_MODE'; enabled: boolean }
  | { type: 'ADD_SCREENSHOT_STEP'; name?: string }
  | { type: 'CLEAR_STEPS' }
  | { type: 'UPDATE_STEP'; step: RecordedStep }
  | { type: 'DELETE_STEP'; stepId: string }
  | { type: 'REORDER_STEPS'; fromIndex: number; toIndex: number };

export type ContentToBackgroundMessage =
  | { type: 'CONTENT_READY' }
  | { type: 'RECORD_STEP'; step: RecordedStep; meta?: StepCaptureMeta };

export type BackgroundToContentMessage =
  | { type: 'SYNC_RECORDER_STATE'; status: RecordingStatus; assertMode: boolean }
  | { type: 'FLUSH_AND_STOP' };

export type BackgroundToSidePanelMessage = {
  type: 'STATE_UPDATED';
  state: SessionState;
};

export type RuntimeMessage =
  | SidePanelToBackgroundMessage
  | ContentToBackgroundMessage
  | BackgroundToContentMessage
  | BackgroundToSidePanelMessage;

export interface StateResponse {
  ok: true;
  state: SessionState;
}

export interface ErrorResponse {
  ok: false;
  error: string;
}

export type RuntimeResponse = StateResponse | ErrorResponse;
