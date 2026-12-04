import type { AppToGuest } from '@slideworks/core/liveSpeech/guestBridge';
import type { KeyValueStore } from '@slideworks/core/platform';
import { useEffect, useMemo, useRef, useSyncExternalStore, type ReactNode } from 'react';
import type { GuestConnection } from '../guest/guestConnection.types';
import type { LiveSpeechNative } from '../../modules/live-speech/src/LiveSpeech.types';
import { createAppListenController } from './appListenController';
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

// The app's listening controller (C9) for the React tree; the work is in appListenController.
export function AppListenProvider({
  connection,
  language,
  liveSpeech,
  kv,
  postToPage,
  inbox,
  children,
}: AppListenInputs) {
  // The sink may be a new function every render; the controller keeps the latest.
  const sink = useRef(postToPage);
  sink.current = postToPage;
  const controller = useMemo(
    () =>
      createAppListenController({
        connection,
        liveSpeech,
        kv,
        post: (message) => sink.current(message),
        now: () => performance.now(),
      }),
    [connection, liveSpeech, kv],
  );
  useEffect(() => () => controller.dispose(), [controller]);
  useEffect(() => controller.setLanguage(language), [controller, language]);
  useEffect(
    () =>
      inbox.subscribe((tap) => {
        if (tap.type === 'listenTapped') controller.open();
        else controller.stop();
      }),
    [controller, inbox],
  );
  const state = useSyncExternalStore(controller.subscribe, controller.getState);
  const value = useMemo<AppListen>(
    () => ({
      ...state,
      open: controller.open,
      closeSheet: controller.closeSheet,
      start: controller.start,
      stop: controller.stop,
      pause: controller.pause,
      resume: controller.resume,
      previewVoice: controller.previewVoice,
      choose: controller.choose,
      askEarpiece: controller.askEarpiece,
      showRoutePicker: controller.showRoutePicker,
      openVoiceInstaller: controller.openVoiceInstaller,
    }),
    [state, controller],
  );
  return <AppListenContext.Provider value={value}>{children}</AppListenContext.Provider>;
}
