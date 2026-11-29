import {
  getLivePresentations,
  type LivePresentation,
} from '@slideworks/core/liveSpeech/presentations';
import { useQuery, type QueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useSyncExternalStore } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { links } from '../../links';
import { signedInKey } from '../../queries/queryClient';
import { useModelStore } from '../../speech/models/useModelStore';
import type { ModelState, ModelStatus } from '../../speech/models/types';
import { useTheme, type Theme } from '../../theme';
import { presentingTestIds } from './presentingTestIds';

// GET /api/presentations under the signed-in keys, so a 401 and sign-out clear it.
export const presentingQueryKey = signedInKey('presentations');

const presentingQuery = { queryKey: presentingQueryKey, queryFn: getLivePresentations };

// Pull to refresh on the Talks screen re-reads the live talks along with the list (D25).
export function refetchPresenting(client: QueryClient): Promise<void> {
  return client.refetchQueries({ queryKey: presentingQueryKey });
}

// Presenting now (D25): every live talk the person can present, above their talks. Re-read when the app returns to
// the foreground; a tap opens the talk, whose screen takes control itself (D41).
export function PresentingNow() {
  const styles = stylesFor(useTheme());
  const live = useQuery(presentingQuery);
  const { refetch } = live;

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refetch();
    });
    return () => subscription.remove();
  }, [refetch]);

  const talks = live.data?.presentations ?? [];
  return (
    <View testID={presentingTestIds.section}>
      <Text accessibilityRole="header" style={styles.heading}>
        Presenting now
      </Text>
      {live.data !== undefined && talks.length === 0 ? (
        <Text testID={presentingTestIds.empty} style={styles.message}>
          Open a deck&apos;s presenter view on your laptop and it shows up here.
        </Text>
      ) : null}
      {talks.map((talk) => (
        <PresentingRow key={talk.deckId} talk={talk} styles={styles} />
      ))}
    </View>
  );
}

function PresentingRow({ talk, styles }: { talk: LivePresentation; styles: Styles }) {
  const guests = talk.windows.filter((window) => window.role === 'audience').length;
  return (
    <Pressable
      testID={presentingTestIds.row(talk.deckId)}
      accessibilityRole="button"
      onPress={() => router.push(links.talk(talk.deckId))}
      style={styles.row}
    >
      <Text testID={presentingTestIds.rowTitle(talk.deckId)} style={styles.title}>
        {talk.title}
      </Text>
      <Text testID={presentingTestIds.rowSlide(talk.deckId)} style={styles.detail}>
        On your laptop · slide {talk.slide} · {guests} guests
      </Text>
      {talk.inControl !== null ? (
        <Text testID={presentingTestIds.rowInControl(talk.deckId)} style={styles.detail}>
          {talk.inControl} is presenting
        </Text>
      ) : null}
    </Pressable>
  );
}

// The foot of the Talks list: opens the Speech models page, summarising what is on this phone.
export function SpeechModelsRow() {
  const styles = stylesFor(useTheme());
  const store = useModelStore();
  const statuses = useSyncExternalStore(store.subscribe, store.statuses);
  const summary = summarise(statuses);
  return (
    <Pressable
      testID={presentingTestIds.speechModelsRow}
      accessibilityRole="button"
      onPress={() => router.push(links.speechModels())}
      style={styles.row}
    >
      <Text testID={presentingTestIds.speechModelsTitle} style={styles.title}>
        Speech models
      </Text>
      {summary === '' ? null : (
        <Text testID={presentingTestIds.speechModelsSummary} style={styles.detail}>
          {summary}
        </Text>
      )}
    </Pressable>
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

// Hermes may not ship Intl.DisplayNames: without it, or if it throws, the language code stands in.
export function languageName(code: string): string {
  try {
    if (typeof Intl === 'undefined' || typeof Intl.DisplayNames !== 'function') return code;
    const name = new Intl.DisplayNames([code], { type: 'language' }).of(code) ?? code;
    return name.charAt(0).toLocaleUpperCase(code) + name.slice(1);
  } catch {
    return code;
  }
}

type Styles = ReturnType<typeof stylesFor>;

function stylesFor({ colors, space, radius }: Theme) {
  return StyleSheet.create({
    heading: {
      color: colors.muted,
      fontSize: 13,
      fontWeight: '600',
      paddingHorizontal: space.lg,
      paddingTop: space.lg,
      paddingBottom: space.sm,
      backgroundColor: colors.background,
    },
    message: { color: colors.muted, fontSize: 16, padding: space.lg },
    row: {
      marginHorizontal: space.lg,
      marginBottom: space.sm,
      padding: space.md,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    title: { color: colors.text, fontSize: 17, fontWeight: '600' },
    detail: { color: colors.muted, fontSize: 14, marginTop: space.xs },
  });
}
