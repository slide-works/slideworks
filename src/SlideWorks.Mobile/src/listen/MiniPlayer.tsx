import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { PlaysOn } from '@slideworks/core/liveSpeech/listenChoices';
import { GUEST_RIGHT_PANE_WIDTH } from '@slideworks/core/layout/foldLayout';
import { useLayoutSize } from '../layout/useLayoutSize';
import { useGuestPageLayout } from '../screens/guest/GuestLayoutContext';
import type { TFunction } from '@slideworks/core/i18n';
import { useT } from '../i18n/useT';
import { useTheme } from '../theme';
import type { AudioOutput } from '../../modules/live-speech/src/LiveSpeech.types';
import { listenLanguageName } from './listenLanguageName';
import { listenTestIds } from './testIds';
import { useAppListen } from './useAppListen';

export const miniPlayerTestIds = {
  label: 'app-listen-mini-player-label',
  live: 'app-listen-mini-player-live',
  toggle: 'app-listen-mini-player-toggle',
} as const;

// The output the voice is playing on, named as C12 names the Plays on choices. Automatic follows the headphones when
// they are in.
// Only a headphone shows the name the device gave it; the loudspeaker and earpiece are worded here, by kind.
export function outputName(playsOn: PlaysOn, outputs: AudioOutput[], t: TFunction): string {
  switch (playsOn.kind) {
    case 'headphones':
      return playsOn.name;
    case 'earpiece':
      return t('Earpiece');
    case 'loudspeaker':
      return t('Loudspeaker');
    case 'automatic':
      return outputs.find((o) => o.kind === 'headphones')?.name ?? t('Loudspeaker');
  }
}

// The mini player (D16, D32, AC12): language, voice and output with LIVE and Pause while listening; amber while paused.
// Sideways it folds away, because the page's rail already shows listening (D26).
export function MiniPlayer() {
  const listen = useAppListen();
  const { colors, space, radius, type } = useTheme();
  const insets = useSafeAreaInsets();
  const t = useT();
  const { wide } = useLayoutSize();
  const pageLayout = useGuestPageLayout();
  const rightPane = wide && pageLayout === 'two';
  const { status } = listen;
  if (status !== 'listening' && status !== 'paused' && status !== 'pausedHeadphones') return null;
  if (wide && !rightPane) return null;

  const language = listenLanguageName(listen.language ?? '');
  const paused = status !== 'listening';
  const label =
    status === 'pausedHeadphones'
      ? t('Paused: {output} disconnected', {
          output: listen.lastOutput ?? outputName(listen.playsOn, listen.outputs, t),
        })
      : status === 'paused'
        ? t('Paused · {language}', { language })
        : t('{language} · {voice} · {output}', {
            language,
            voice: listen.voice?.name ?? '',
            output: outputName(listen.playsOn, listen.outputs, t),
          });
  const tint = paused ? colors.paused : colors.live;

  return (
    <View
      testID={listenTestIds.miniPlayer}
      style={[
        styles.bar,
        rightPane
          ? {
              position: 'absolute',
              bottom: insets.bottom + space.sm,
              ...paneEdges(true, insets.right, space.sm),
            }
          : { marginHorizontal: space.sm, marginVertical: space.sm },
        {
          padding: space.sm,
          gap: space.sm,
          borderRadius: radius.lg,
          backgroundColor: colors.raised,
          borderColor: tint,
        },
      ]}
    >
      <Text
        testID={miniPlayerTestIds.label}
        numberOfLines={1}
        style={[type.small, styles.label, { color: colors.text }]}
      >
        {label}
      </Text>
      {!paused && (
        <Text
          testID={miniPlayerTestIds.live}
          style={[type.small, { fontWeight: '700', color: tint }]}
        >
          {t('LIVE')}
        </Text>
      )}
      <Pressable
        testID={miniPlayerTestIds.toggle}
        accessibilityRole="button"
        accessibilityLabel={paused ? t('Resume') : t('Pause')}
        onPress={paused ? listen.resume : listen.pause}
        style={[styles.toggle, { borderColor: tint, borderRadius: radius.pill }]}
      >
        <Text style={[type.small, { fontWeight: '600', color: tint }]}>
          {paused ? t('Resume') : t('Pause')}
        </Text>
      </Pressable>
    </View>
  );
}

// Upright it spans the screen; at the foot of the right pane it is the pane's width plus the right inset (C7, D13).
export function paneEdges(rightPane: boolean, rightInset: number, gutter: number) {
  return rightPane
    ? { right: 0, width: GUEST_RIGHT_PANE_WIDTH + rightInset, paddingRight: rightInset + gutter }
    : { left: gutter, right: gutter };
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', borderWidth: 1.5 },
  label: { flex: 1, fontWeight: '600' },
  toggle: { minHeight: 36, paddingHorizontal: 12, justifyContent: 'center', borderWidth: 1.5 },
});
