import type { AppToGuest } from '@slideworks/core/liveSpeech/guestBridge';
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { GuestConnectionProvider, useGuestConnection } from '../../guest/GuestConnectionContext';
import { createHubRelay } from '../../guest/hubRelay';
import { AppListenProvider } from '../../listen/AppListenProvider';
import { AppListenSheet } from '../../listen/AppListenSheet';
import { BetterVoiceSheet } from '../../listen/BetterVoiceSheet';
import { HeadphonesToast } from '../../listen/HeadphonesToast';
import { MiniPlayer } from '../../listen/MiniPlayer';
import { createPageInbox } from '../../listen/pageInbox';
import { HOSTED_SERVER } from '../../links';
import { useAppRuntime } from '../../platform/appRuntime';
import type { LiveSpeechNative } from '../../../modules/live-speech/src/LiveSpeech.types';
import { JoinStates } from '../join/JoinScreen';
import { useGuestTalk } from '../join/useGuestTalk';
import { PageMessageContext } from './PageMessageContext';
import { routeFromPage } from './routeFromPage';
import { guestScreenTestIds } from './testIds';

export type GuestScreenProps = {
  code: string;
  server?: string;
  // The native module; null where there is none.
  liveSpeech: LiveSpeechNative | null;
  // The WebView sink: where messages for the page go.
  postToPage(message: AppToGuest): void;
};

// The guest's screen for a talk (C11): one hub connection, the listening controller and its sheets over the talk. The
// lobby, ended, refused and offline states are the join screen's.
export function GuestScreen({ code, server, liveSpeech, postToPage }: GuestScreenProps) {
  const origin = server || HOSTED_SERVER;
  return (
    <GuestConnectionProvider origin={origin} code={code}>
      <GuestScreenBody
        code={code}
        origin={origin}
        liveSpeech={liveSpeech}
        postToPage={postToPage}
      />
    </GuestConnectionProvider>
  );
}

function GuestScreenBody({
  code,
  origin,
  liveSpeech,
  postToPage,
}: {
  code: string;
  origin: string;
  liveSpeech: LiveSpeechNative | null;
  postToPage: GuestScreenProps['postToPage'];
}) {
  const { kv } = useAppRuntime();
  const connection = useGuestConnection();
  const talk = useGuestTalk(origin, code);
  const [language, setLanguage] = useState<string | null>(null);
  const inbox = useMemo(createPageInbox, []);
  const relay = useMemo(() => createHubRelay(connection, postToPage), [connection, postToPage]);
  // A relay is disposed when it is replaced and when the screen goes.
  useEffect(() => () => relay.dispose(), [relay]);
  const onPageMessage = (data: unknown) =>
    routeFromPage(data, {
      language: (message) => setLanguage(message.language),
      tap: inbox.push,
      relay: relay.handle,
    });

  return (
    <AppListenProvider
      connection={connection}
      language={language}
      liveSpeech={liveSpeech}
      kv={kv}
      postToPage={postToPage}
      inbox={inbox}
    >
      <PageMessageContext.Provider value={onPageMessage}>
        <JoinStates code={code} origin={origin} talk={talk} />
        {talk.status === 'joined' && talk.state.phase === 'live' && <GuestPageHost />}
        <AppListenSheet />
        <BetterVoiceSheet />
        <MiniPlayer />
        <HeadphonesToast />
      </PageMessageContext.Provider>
    </AppListenProvider>
  );
}

// TODO: the full-screen WebView of the guest page (C3 headers, C7 flag), replacing the join states once it has loaded;
// its onMessage is usePageMessage().
function GuestPageHost() {
  return <View testID={guestScreenTestIds.pageHost} />;
}
