import { showsListen } from '@slideworks/core/liveSpeech/listenQueue';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import { useCaptionFeed, type CaptionSource } from '../../captions/captionFeed';
import { useGuestLanguageCode } from '../language/GuestLanguageContext';
import type { AudienceStatus } from '../useAudience';
import { createBridgeListen, viewOf, type BridgeView } from './bridgeListen';
import { createBrowserSpeechEngine, type SpeechEngine } from './speechEngine';
import type { ScreenLock } from './screenLock';
import { ListenContext } from './useListen';
import type { ListenControl, WebVoice } from './types';

const BRIDGE_OFF: BridgeView = {
  status: 'off',
  readingSeq: null,
  nextSeq: null,
  skipped: 0,
  skippedAt: null,
};

// The page's listening controller, mounted once in GuestFollowing around the captions and the landscape layer (C6).
// engine and screenLock are the seams; the page passes none and gets the browser's.
// TODO: the real controller: queue, speech, wake-lock reasons and the hub's SetListening. This stub reports `shown` and
// the engine's voices and keeps everything else off. Inside the app the bridge decides the view.
export function ListenProvider({
  captions,
  audienceStatus,
  engine,
  override,
  children,
}: {
  captions: CaptionSource;
  // The controller's inputs, unused until the real controller.
  setListening: (listening: boolean) => Promise<void>;
  audienceStatus: AudienceStatus;
  speakerName: string;
  engine?: SpeechEngine;
  screenLock?: ScreenLock;
  // A seam for component tests: fields laid over the controller's view, for states the stub can't reach yet (resumable).
  override?: Partial<ListenControl>;
  children: ReactNode;
}): ReactNode {
  const { code = '' } = useParams();
  const language = useGuestLanguageCode();
  const feed = useCaptionFeed(captions);
  const shown = showsListen(feed.state?.listening ?? [], language);
  const speech = useMemo(() => engine ?? createBrowserSpeechEngine(), [engine]);
  const bridge = useMemo(() => createBridgeListen(), []);
  const [voices, setVoices] = useState<WebVoice[] | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [appView, setAppView] = useState<BridgeView>(BRIDGE_OFF);

  useEffect(() => bridge?.onListenState((state) => setAppView(viewOf(state))), [bridge]);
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
    () => ({
      shown,
      ...(bridge ? appView : BRIDGE_OFF),
      sheetOpen: bridge ? false : sheetOpen,
      language,
      voices,
      open: () => {
        if (bridge) return bridge.listenTapped();
        setSheetOpen(true);
        setVoices(null);
        void speech.voices().then(setVoices);
      },
      closeSheet: () => setSheetOpen(false),
      preview: () => undefined,
      start: () => undefined,
      stop: () => bridge?.stopTapped(),
      resume: () => bridge?.listenTapped(),
      setLandscapeCaptions: () => undefined,
      ...override,
    }),
    [override, shown, bridge, appView, sheetOpen, language, voices, speech],
  );
  return <ListenContext value={control}>{children}</ListenContext>;
}
