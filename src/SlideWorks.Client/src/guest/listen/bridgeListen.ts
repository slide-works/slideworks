import {
  bridgeAvailable,
  parseFromApp,
  type GuestToApp,
  type ListenState,
} from '@slideworks/core/liveSpeech/guestBridge';
import type { ListenControl } from './types';

// The page side of the app's listen bridge (C7). In the app the native sheet and player do the listening; the page only
// reports what it knows and shows what the app says.
type BridgeWindow = Window & {
  slideWorksApp?: { bridge?: unknown };
  ReactNativeWebView?: { postMessage(message: string): void };
};

export type BridgeListen = {
  guestReady(code: string, language: string | null, showsListen: boolean): void;
  language(language: string | null, showsListen: boolean): void;
  listenTapped(): void;
  stopTapped(): void;
  // Calls cb with every listenState the app sends; returns the unsubscribe.
  onListenState(cb: (state: ListenState) => void): () => void;
};

// The fields of ListenControl the app's listenState decides, one to one.
export type BridgeView = Pick<
  ListenControl,
  'status' | 'readingSeq' | 'nextSeq' | 'skipped' | 'skippedAt'
>;

export const viewOf = (state: ListenState): BridgeView => ({
  status: state.status,
  readingSeq: state.readingSeq,
  nextSeq: state.nextSeq,
  skipped: state.skipped,
  skippedAt: state.skippedAt,
});

// null outside the app.
export function createBridgeListen(win: BridgeWindow = window): BridgeListen | null {
  const native = win.ReactNativeWebView;
  if (!bridgeAvailable(win) || native === undefined) return null;
  const post = (message: GuestToApp) => native.postMessage(JSON.stringify(message));
  return {
    guestReady: (code, language, showsListen) =>
      post({ type: 'guestReady', code, language, showsListen }),
    language: (language, showsListen) => post({ type: 'language', language, showsListen }),
    listenTapped: () => post({ type: 'listenTapped' }),
    stopTapped: () => post({ type: 'stopTapped' }),
    onListenState(cb) {
      // The app posts on window (Android) or document (iOS), as SpeakerViewPage reads it.
      const handler = (event: Event) => {
        const message = parseFromApp((event as MessageEvent).data);
        if (message !== null && message.type === 'listenState') cb(message);
      };
      win.addEventListener('message', handler);
      win.document.addEventListener('message', handler);
      return () => {
        win.removeEventListener('message', handler);
        win.document.removeEventListener('message', handler);
      };
    },
  };
}
