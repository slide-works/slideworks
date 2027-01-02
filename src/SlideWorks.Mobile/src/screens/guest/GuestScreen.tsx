import type { GuestPageLayout } from '@slideworks/core/liveSpeech/guestBridge';
import { useKeepAwake } from 'expo-keep-awake';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GuestConnectionProvider, useGuestConnection } from '../../guest/GuestConnectionContext';
import { createHubRelay } from '../../guest/hubRelay';
import { AppListenProvider } from '../../listen/AppListenProvider';
import { AppListenSheet } from '../../listen/AppListenSheet';
import { HeadphonesToast } from '../../listen/HeadphonesToast';
import { MiniPlayer } from '../../listen/MiniPlayer';
import { createPageInbox } from '../../listen/pageInbox';
import { HOSTED_SERVER } from '../../links';
import { useT } from '../../i18n/useT';
import { useAppRuntime } from '../../platform/appRuntime';
import { joinTestIds } from '../join/testIds';
import type { LiveSpeechNative } from '../../../modules/live-speech/src/LiveSpeech.types';
import { useTheme } from '../../theme';
import { Button } from '../../ui';
import { JoinStates } from '../join/JoinScreen';
import { useGuestTalk } from '../join/useGuestTalk';
import { GuestPageView, type PageSink } from './GuestPageView';
import { GuestLayoutContext } from './GuestLayoutContext';
import { PageMessageContext } from './PageMessageContext';
import { routeFromPage } from './routeFromPage';
import { guestScreenTestIds } from './testIds';

export type GuestScreenProps = {
  code: string;
  server?: string;
  // The native module; null where there is none.
  liveSpeech: LiveSpeechNative | null;
  immersive?: boolean;
  // The WebView's sink: where messages for the page go (listenState, the relay's hub messages).
  sink: PageSink;
};

// The guest's screen for a talk (C11): one hub connection, the listening controller and its sheets over the talk. The
// lobby, ended, refused and offline states are the join screen's; with files for the audience, the web page is shown in
// the lobby and after the end too, because the files are on it.
export function GuestScreen({
  code,
  server,
  liveSpeech,
  sink,
  immersive = false,
}: GuestScreenProps) {
  const origin = server || HOSTED_SERVER;
  // Retry on the offline state joins again on a new connection.
  const [attempt, setAttempt] = useState(0);
  return (
    <GuestConnectionProvider key={attempt} origin={origin} code={code}>
      <GuestScreenBody
        code={code}
        origin={origin}
        liveSpeech={liveSpeech}
        sink={sink}
        immersive={immersive}
        retryJoin={() => setAttempt((n) => n + 1)}
      />
    </GuestConnectionProvider>
  );
}

function GuestScreenBody({
  code,
  origin,
  liveSpeech,
  sink,
  immersive,
  retryJoin,
}: {
  code: string;
  origin: string;
  liveSpeech: LiveSpeechNative | null;
  sink: PageSink;
  immersive: boolean;
  retryJoin(): void;
}) {
  const { kv, platform } = useAppRuntime();
  const insets = useSafeAreaInsets();
  const { colors, type } = useTheme();
  const t = useT();
  const postToPage = sink.post;
  // The page is shown once it has loaded. A load failure during the live talk is the offline state; in the lobby or after
  // the end it leaves the join screen's state for that phase, and says so when there are files. Retry loads it again.
  const [pageLoaded, setPageLoaded] = useState(false);
  const [pageFailure, setPageFailure] = useState<'live' | 'notLive' | null>(null);
  const [pageAttempt, setPageAttempt] = useState(0);
  const connection = useGuestConnection();
  const talk = useGuestTalk(origin, code);
  // The layout the page last reported (C7), kept until the page reloads.
  const [pageLayout, setPageLayout] = useState<GuestPageLayout>('one');
  const [language, setLanguage] = useState<string | null>(null);
  const inbox = useMemo(createPageInbox, []);
  const relay = useMemo(() => createHubRelay(connection, postToPage), [connection, postToPage]);
  // A relay is disposed when it is replaced and when the screen goes.
  useEffect(() => () => relay.dispose(), [relay]);
  const onPageMessage = (data: unknown) =>
    routeFromPage(data, {
      layout: (message) => setPageLayout(message.layout),
      language: (message) => setLanguage(message.language),
      tap: inbox.push,
      relay: relay.handle,
    });

  const joined = talk.status === 'joined';
  const live = talk.status === 'joined' && talk.state.phase === 'live';
  const showPage =
    talk.status === 'joined' &&
    (live || pageLoaded || talk.view.hasFiles === true) &&
    pageFailure === null;
  const reloadPage = () => {
    setPageFailure(null);
    setPageLayout('one');
    setPageAttempt((n) => n + 1);
  };
  // A talk that goes live tries again a page that failed while it wasn't.
  useEffect(() => {
    if (live) setPageFailure((failure) => (failure === 'notLive' ? null : failure));
  }, [live]);

  return (
    <AppListenProvider
      connection={connection}
      language={language}
      liveSpeech={liveSpeech}
      kv={kv}
      postToPage={postToPage}
      inbox={inbox}
    >
      <GuestLayoutContext.Provider value={pageLayout}>
        <PageMessageContext.Provider value={onPageMessage}>
          {joined && <KeepAwake />}
          <View
            style={[
              styles.content,
              { paddingBottom: pageLoaded && !immersive ? insets.bottom : 0 },
            ]}
          >
            <View style={styles.content}>
              {!pageLoaded && <JoinStates code={code} origin={origin} talk={talk} />}
              {pageFailure === 'live' && (
                <View style={styles.offline}>
                  <Text testID={joinTestIds.offline} style={[type.body, { color: colors.text }]}>
                    {t('Can’t reach the talk right now.')}
                  </Text>
                  <Button
                    testID={guestScreenTestIds.retry}
                    label={t('Try again')}
                    onPress={reloadPage}
                  />
                </View>
              )}
              {pageFailure === 'notLive' && joined && talk.view.hasFiles && (
                <View style={styles.offline}>
                  <Text
                    testID={guestScreenTestIds.filesFailed}
                    style={[type.body, { color: colors.text }]}
                  >
                    {t("Couldn't load the files.")}
                  </Text>
                  {/* Offline, the Try again below joins again, which loads the page too. */}
                  {!talk.offline && (
                    <Button
                      testID={guestScreenTestIds.retry}
                      label={t('Try again')}
                      onPress={reloadPage}
                    />
                  )}
                </View>
              )}
              {joined && talk.offline && !pageLoaded && (
                <Button
                  testID={guestScreenTestIds.retry}
                  label={t('Try again')}
                  onPress={retryJoin}
                />
              )}
              {showPage && (
                <GuestPageView
                  key={pageAttempt}
                  origin={origin}
                  code={code}
                  headers={platform.guestHeaders(origin)}
                  sink={sink}
                  onMessage={onPageMessage}
                  onLoaded={() => setPageLoaded(true)}
                  onFailed={() => {
                    setPageLoaded(false);
                    setPageLayout('one');
                    setPageFailure(live ? 'live' : 'notLive');
                  }}
                  visible={pageLoaded}
                />
              )}
            </View>
            <MiniPlayer />
          </View>
          <AppListenSheet />
          <HeadphonesToast />
        </PageMessageContext.Provider>
      </GuestLayoutContext.Provider>
    </AppListenProvider>
  );
}

// The screen stays on while the guest is joined (D26).
function KeepAwake() {
  useKeepAwake('guest-talk');
  return null;
}

const styles = StyleSheet.create({
  content: { flex: 1 },
  offline: { padding: 24, gap: 16 },
});
