import {
  getLivePresentations,
  type LivePresentation,
} from '@slideworks/core/liveSpeech/presentations';
import { useQuery, type QueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { AppState, Pressable, Text, View } from 'react-native';
import { links } from '../../links';
import { signedInKey } from '../../queries/queryClient';
import { useModelStore } from '../../speech/models/useModelStore';
import { languageName } from '../../speech/languageName';
import type { ModelState, ModelStatus } from '../../speech/models/types';
import { useTheme } from '../../theme';
import { Card, ListRow, Pill, SectionLabel } from '../../ui';
import { NextPicture } from '../talk/parts/SlideView';
import { presentingTestIds } from './presentingTestIds';

// GET /api/presentations under the signed-in keys, so a 401 and sign-out clear it.
export const presentingQueryKey = signedInKey('presentations');

// The server lists a deck only while its presenter view is open on the laptop, so Home re-reads every few seconds.
export const PRESENTING_REFRESH_MS = 5000;

// Pull to refresh on Home re-reads the live talks (D25).
export function refetchPresenting(client: QueryClient): Promise<void> {
  return client.refetchQueries({ queryKey: presentingQueryKey });
}

// Presenting now (D25): every live talk the person can present. Re-read every 5 s while Home is `focused` and the app is
// active, and when the app returns to the foreground; a tap opens the talk, whose screen takes control itself (D41).
export function PresentingNow({ focused }: { focused: boolean }) {
  const { colors, space, type } = useTheme();
  const [active, setActive] = useState(AppState.currentState !== 'background');
  const live = useQuery({
    queryKey: presentingQueryKey,
    queryFn: getLivePresentations,
    refetchInterval: focused && active ? PRESENTING_REFRESH_MS : false,
  });
  const { refetch } = live;

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      setActive(state === 'active');
      if (state === 'active') void refetch();
    });
    return () => subscription.remove();
  }, [refetch]);

  const talks = live.data?.presentations ?? [];
  return (
    <View testID={presentingTestIds.section} style={{ gap: space.sm }}>
      <SectionLabel>Presenting now</SectionLabel>
      {live.data !== undefined && talks.length === 0 ? (
        <Text testID={presentingTestIds.empty} style={[type.body, { color: colors.muted }]}>
          Open a deck&apos;s presenter view on your laptop and it shows up here.
        </Text>
      ) : null}
      {talks.map((talk) => (
        <PresentingRow key={talk.deckId} talk={talk} />
      ))}
    </View>
  );
}

function PresentingRow({ talk }: { talk: LivePresentation }) {
  const { colors, space, type } = useTheme();
  const guests = talk.windows.filter((window) => window.role === 'audience').length;
  return (
    <Pressable
      testID={presentingTestIds.row(talk.deckId)}
      accessibilityRole="button"
      onPress={() => router.push(links.talk(talk.deckId))}
    >
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <View style={{ width: 96 }}>
          <NextPicture deckId={talk.deckId} slide={talk.slide} />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: space.xs }}>
          <Text
            testID={presentingTestIds.rowTitle(talk.deckId)}
            numberOfLines={2}
            style={[type.body, { color: colors.text, fontWeight: '600' }]}
          >
            {talk.title}
          </Text>
          <Text
            testID={presentingTestIds.rowSlide(talk.deckId)}
            style={[type.small, { color: colors.muted }]}
          >
            On your laptop · slide {talk.slide} · {guests} guests
          </Text>
          {talk.inControl !== null ? (
            <Text
              testID={presentingTestIds.rowInControl(talk.deckId)}
              style={[type.small, { color: colors.muted }]}
            >
              {talk.inControl} is presenting
            </Text>
          ) : null}
          <Pill tone="live" label="Live" testID={presentingTestIds.rowLive(talk.deckId)} />
        </View>
      </Card>
    </Pressable>
  );
}

// The foot of Home: opens the Speech models page, summarising what is on this phone.
export function SpeechModelsRow() {
  const store = useModelStore();
  const statuses = useSyncExternalStore(store.subscribe, store.statuses);
  const summary = summarise(statuses);
  return (
    <ListRow
      testID={presentingTestIds.speechModelsRow}
      title="Speech models"
      detail={summary === '' ? undefined : summary}
      onPress={() => router.push(links.speechModels())}
    />
  );
}

const STATE_TEXT: Record<ModelState, string> = {
  ready: 'ready',
  missing: 'not downloaded',
  downloading: 'downloading',
  waitingForWifi: 'waiting for Wi-Fi',
  failed: 'download failed',
};

// "English ready · ไทย not downloaded": one entry per language model, named in its own language.
function summarise(statuses: ModelStatus[]): string {
  return statuses
    .filter((status) => status.purpose === 'stt' && status.lang !== null)
    .map((status) => `${languageName(status.lang ?? '')} ${STATE_TEXT[status.state]}`)
    .join(' · ');
}
