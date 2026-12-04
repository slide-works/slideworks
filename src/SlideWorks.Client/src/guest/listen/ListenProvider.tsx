import { showsListen } from '@slideworks/core/liveSpeech/listenQueue';
import type { ChoiceStore } from '@slideworks/core/liveSpeech/listenChoices';
import { platform } from '@slideworks/core/platform';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import { useCaptionFeed, type CaptionSource } from '../../captions/captionFeed';
import { useGuestLanguageCode } from '../language/GuestLanguageContext';
import type { AudienceStatus } from '../useAudience';
import { createBridgeListen, viewOf, type BridgeView } from './bridgeListen';
import { createBrowserSpeechEngine, type SpeechEngine } from './speechEngine';
import { createWakeLock, type ScreenLock } from './screenLock';
import { createListenController, documentHost } from './listenController';
import { ListenContext } from './useListen';
import type { ListenControl } from './types';

// C5's store through the platform seam; a store that is blocked or throws means choices are not remembered, nothing more.
function safeStore(): ChoiceStore {
  const through = <T,>(act: (store: ChoiceStore) => T, otherwise: T): T => {
    try {
      return act(platform().persistentStore());
    } catch {
      return otherwise;
    }
  };
  return {
    getItem: (k) => through((s) => s.getItem(k), null),
    setItem: (k, v) => through((s) => s.setItem(k, v), undefined),
  };
}

const BRIDGE_OFF: BridgeView = {
  status: 'off',
  readingSeq: null,
  nextSeq: null,
  skipped: 0,
  skippedAt: null,
};

// The page's listening controller, mounted once in GuestFollowing around the captions and the landscape layer (C6).
// engine and screenLock are the seams; the page passes none and gets the browser's. Inside the app the bridge decides
// the view and the page never listens or calls SetListening itself (native does).
export function ListenProvider({
  captions,
  setListening,
  audienceStatus,
  speakerName,
  engine,
  screenLock,
  children,
}: {
  captions: CaptionSource;
  setListening: (listening: boolean) => Promise<void>;
  audienceStatus: AudienceStatus;
  speakerName: string;
  engine?: SpeechEngine;
  screenLock?: ScreenLock;
  children: ReactNode;
}): ReactNode {
  const { code = '' } = useParams();
  const language = useGuestLanguageCode();
  const feed = useCaptionFeed(captions);
  const shown = showsListen(feed.state?.listening ?? [], language);
  const bridge = useMemo(() => createBridgeListen(), []);
  const [appView, setAppView] = useState<BridgeView>(BRIDGE_OFF);

  const [controller] = useState(() =>
    createListenController({
      engine: engine ?? createBrowserSpeechEngine(),
      screenLock: screenLock ?? createWakeLock(),
      store: safeStore(),
      host: documentHost(),
      now: () => performance.now(),
    }),
  );
  useEffect(() => controller.setHub(setListening), [controller, setListening]);
  const web = useSyncExternalStore(controller.subscribe, controller.getState);

  useEffect(() => bridge?.onListenState((state) => setAppView(viewOf(state))), [bridge]);
  useEffect(() => (bridge ? undefined : controller.attach()), [bridge, controller]);
  useEffect(
    () =>
      bridge ? undefined : captions.subscribe((e) => e.type === 'caption' && controller.hear(e)),
    [bridge, captions, controller],
  );
  useEffect(() => {
    if (!bridge) controller.setLanguage(language);
  }, [bridge, controller, language]);
  useEffect(() => {
    if (!bridge) controller.setAudienceStatus(audienceStatus);
  }, [bridge, controller, audienceStatus]);
  // Listen is no longer offered because the speaker now speaks the guest's language: stop. An off state is not that: every
  // join starts the feed with an off state before the room's catch-up, and listening carries on through it.
  const roomRunning = feed.state !== null && feed.state.state !== 'off';
  useEffect(() => {
    if (!bridge && roomRunning && !shown) controller.stop();
  }, [bridge, controller, roomRunning, shown]);

  // guestReady once the page has joined, then `language` on every change.
  const announced = useRef(false);
  const joined = audienceStatus === 'live';
  useEffect(() => {
    if (!bridge || !joined) return;
    if (announced.current) bridge.language(language, shown);
    else bridge.guestReady(code, language, shown);
    announced.current = true;
  }, [bridge, joined, code, language, shown]);

  const control = useMemo<ListenControl>(
    () =>
      bridge
        ? {
            shown,
            speakerName,
            ...appView,
            sheetOpen: false,
            language,
            voices: null,
            open: () => bridge.listenTapped(),
            closeSheet: () => undefined,
            preview: () => undefined,
            start: () => undefined,
            stop: () => bridge.stopTapped(),
            resume: () => bridge.listenTapped(),
            setLandscapeCaptions: () => undefined,
          }
        : {
            shown,
            speakerName,
            ...web,
            language,
            open: controller.open,
            closeSheet: controller.closeSheet,
            preview: controller.preview,
            start: controller.start,
            stop: controller.stop,
            resume: controller.resume,
            setLandscapeCaptions: controller.setLandscapeCaptions,
          },
    [shown, speakerName, bridge, appView, web, language, controller],
  );
  return <ListenContext value={control}>{children}</ListenContext>;
}
