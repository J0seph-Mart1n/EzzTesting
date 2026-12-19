import type {
  BackgroundToContentMessage,
  ContentToBackgroundMessage,
} from '../core/types/messages';
import { EventCaptureEngine } from '../core/recorder/eventCapture';

declare global {
  interface Window {
    __EZZTESTING_RECORDER_INITIALIZED__?: boolean;
  }
}

function sendToBackground(message: ContentToBackgroundMessage): void {
  try {
    chrome.runtime.sendMessage(message).catch(() => {
      // Extension context may be unloading or side panel closed
    });
  } catch {
    // Ignore invalidated extension context errors during reload
  }
}

export default defineContentScript({
  matches: ['<all_urls>'],
  allFrames: true,
  runAt: 'document_idle',
  main() {
    if (window.__EZZTESTING_RECORDER_INITIALIZED__) {
      sendToBackground({ type: 'CONTENT_READY' });
      return;
    }
    window.__EZZTESTING_RECORDER_INITIALIZED__ = true;

    const engine = new EventCaptureEngine((step, meta) => {
      sendToBackground({
        type: 'RECORD_STEP',
        step,
        meta,
      });
    });

    chrome.runtime.onMessage.addListener(
      (
        message: BackgroundToContentMessage,
        _sender,
        sendResponse: (response: { ok: boolean }) => void
      ) => {
        if (!message || typeof message !== 'object' || !('type' in message)) {
          return false;
        }

        switch (message.type) {
          case 'SYNC_RECORDER_STATE':
            if (message.status === 'recording') {
              engine.start(message.assertMode);
              engine.setAssertMode(message.assertMode);
            } else {
              engine.stop();
            }
            sendResponse({ ok: true });
            return false;

          case 'FLUSH_AND_STOP':
            engine.stop();
            sendResponse({ ok: true });
            return false;

          default:
            return false;
        }
      }
    );

    // Request current state from background on initial load / reload / iframe mount
    sendToBackground({ type: 'CONTENT_READY' });
  },
});
