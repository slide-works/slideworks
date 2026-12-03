import type { AppToGuest } from '@slideworks/core/liveSpeech/guestBridge';
import { showsListen } from '@slideworks/core/liveSpeech/listenQueue';
import type { KeyValueStore } from '@slideworks/core/platform';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { GuestConnection } from '../guest/guestConnection.types';
import type { LiveSpeechNative } from '../../modules/live-speech/src/LiveSpeech.types';
import type { PageInbox } from './pageInbox';
import type { AppListen } from './types';
import { AppListenContext } from './useAppListen';

export type AppListenInputs = {
  connection: GuestConnection;
  // The language the page last reported (C7); null before it is joined.
  language: string | null;
  // The native module; null where there is none.
  liveSpeech: LiveSpeechNative | null;
  kv: KeyValueStore;
  // The WebView sink: listenState goes here on every change.
  postToPage(message: AppToGuest): void;
  // The page's Listen and Stop taps.
  inbox: PageInbox;
  children: ReactNode;
};

const noop = () => undefined;
const none = () => Promise.resolve();

// The app's listening controller (C9).
// TODO: the real controller: voices, choices, start and stop through the native module, listenState posts, and
// SetListening through the connection. For now Listen is shown from the captions state and status stays off.
export function AppListenProvider({ connection, language, children }: AppListenInputs) {
  const [spoken, setSpoken] = useState<string[]>([]);
  useEffect(
    () =>
      connection.onEvent((event) => {
        if (event.type === 'captionsState') setSpoken(event.listening);
      }),
    [connection],
  );
  const value = useMemo<AppListen>(
    () => ({
      shown: showsListen(spoken, language),
      status: 'off',
      error: null,
      language,
      voices: [],
      voice: null,
      rate: 1,
      zhHant: null,
      playsOn: { kind: 'automatic' },
      outputs: [],
      playsOnRefused: null,
      pendingOutput: null,
      earpiece: 'undetermined',
      readingSeq: null,
      nextSeq: null,
      skipped: 0,
      skippedAt: null,
      lastOutput: null,
      sheetOpen: false,
      open: noop,
      closeSheet: noop,
      start: none,
      stop: noop,
      pause: noop,
      resume: noop,
      previewVoice: noop,
      choose: none,
      askEarpiece: none,
      showRoutePicker: noop,
      openVoiceInstaller: none,
    }),
    [spoken, language],
  );
  return <AppListenContext.Provider value={value}>{children}</AppListenContext.Provider>;
}
