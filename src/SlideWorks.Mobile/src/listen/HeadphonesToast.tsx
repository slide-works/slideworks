import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { PlaysOn } from '@slideworks/core/liveSpeech/listenChoices';
import { useTheme } from '../theme';
import { Chip } from '../ui';
import { listenTestIds } from './testIds';
import { useAppListen } from './useAppListen';

export const headphonesToastTestIds = {
  message: 'app-listen-headphones-toast-message',
  loudspeaker: 'app-listen-headphones-toast-loudspeaker',
  earpiece: 'app-listen-headphones-toast-earpiece',
} as const;

// Room for the mini player under the toast.
const MINI_PLAYER_ROOM = 64;

// The headphones-out toast (D16, D32): native paused the speech; one tap on an output left sets Plays on and carries on.
export function HeadphonesToast() {
  const listen = useAppListen();
  const { colors, space, radius, type } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  if (listen.status !== 'pausedHeadphones' || width > height) return null;

  const left = new Set(listen.outputs.map((o) => o.kind));
  const choose = async (playsOn: PlaysOn) => {
    await listen.choose({ playsOn });
    listen.resume();
  };

  return (
    <View
      testID={listenTestIds.headphonesToast}
      style={[
        styles.toast,
        {
          bottom: insets.bottom + space.sm + MINI_PLAYER_ROOM,
          left: space.sm,
          right: space.sm,
          padding: space.sm,
          gap: space.xs,
          borderRadius: radius.lg,
          backgroundColor: colors.raised,
          borderColor: colors.paused,
        },
      ]}
    >
      <Text testID={headphonesToastTestIds.message} style={[type.small, { color: colors.text }]}>
        {`Paused: ${listen.lastOutput ?? ''} disconnected.`}
      </Text>
      <View style={[styles.chips, { gap: space.xs }]}>
        {left.has('loudspeaker') && (
          <Chip
            testID={headphonesToastTestIds.loudspeaker}
            label="Loudspeaker"
            on={false}
            onPress={() => void choose({ kind: 'loudspeaker' })}
          />
        )}
        {left.has('earpiece') && (
          <Chip
            testID={headphonesToastTestIds.earpiece}
            label="Earpiece"
            on={false}
            onPress={() => void choose({ kind: 'earpiece' })}
          />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  toast: { position: 'absolute', borderWidth: 1.5 },
  chips: { flexDirection: 'row', flexWrap: 'wrap' },
});
