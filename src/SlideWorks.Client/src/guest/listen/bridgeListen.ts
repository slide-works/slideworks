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
  // The app's skippedAt is on React Native's clock, which starts elsewhere than this page's (D49): it only marks that a
  // skip happened. A new non-null value is stamped with the page's own clock; null stays null.
  let sentSkippedAt: number | null = null;
  let stampedSkippedAt: number | null = null;
  const stamped = (state: ListenState): ListenState => {
    if (state.skippedAt === null) {
      sentSkippedAt = null;
      stampedSkippedAt = null;
    } else if (state.skippedAt !== sentSkippedAt) {
      sentSkippedAt = state.skippedAt;
      stampedSkippedAt = performance.now();
    }
    return { ...state, skippedAt: stampedSkippedAt };
  };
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
        if (message !== null && message.type === 'listenState') cb(stamped(message));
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
