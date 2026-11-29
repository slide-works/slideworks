import { Pressable, StyleSheet, Text, View } from 'react-native';
import { radius, space, useTheme } from '../../../theme';
import { talkTestIds } from '../testIds';
import type { ActionRowProps } from './props';

const LIVE = '#8b5cf6';
const PAUSED = '#f59e0b';
const OFFLINE = '#ea580c';

type CaptionsState = ActionRowProps['captions'];

// The Subtitles button's label (L12) and the colour of its pressed look: purple live, amber paused, orange offline.
function subtitlesLook(state: CaptionsState): { label: string; name: string; tint: string | null } {
  switch (state) {
    case 'live':
      return { label: 'Live', name: 'Subtitles · Live', tint: LIVE };
    case 'paused':
      return { label: 'Paused', name: 'Subtitles · Paused', tint: PAUSED };
    case 'offline':
      return { label: 'Offline', name: 'Subtitles · Offline', tint: OFFLINE };
    case 'off':
      return { label: 'Subtitles', name: 'Subtitles · Off', tint: null };
    case 'needsSetup':
      return { label: 'Subtitles', name: 'Subtitles · Needs setup', tint: null };
    case 'starting':
      return { label: 'Subtitles', name: 'Subtitles · Starting', tint: null };
  }
}

type ButtonProps = {
  testID: string;
  label: string;
  name?: string;
  glyph: string;
  pressed?: boolean;
  tint?: string | null;
  disabled: boolean;
  onPress(): void;
};

function ActionButton({
  testID,
  label,
  name,
  glyph,
  pressed,
  tint,
  disabled,
  onPress,
}: ButtonProps) {
  const { colors } = useTheme();
  const on = pressed || Boolean(tint);
  const accent = tint ?? colors.accent;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={name ?? label}
      accessibilityState={{ disabled, selected: pressed }}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.button,
        { backgroundColor: colors.surface, borderColor: on ? accent : colors.border },
        disabled && styles.disabled,
      ]}
    >
      <Text style={[styles.glyph, { color: on ? accent : colors.muted }]}>{glyph}</Text>
      <Text style={[styles.label, { color: on ? accent : colors.muted }]}>{label}</Text>
    </Pressable>
  );
}

// Slides, Skip deep dives, Blackout, Join code and Subtitles (D12). Nothing fires while another phone holds control.
export function ActionRow({
  black,
  skipDeepDives,
  joinBar,
  captions,
  disabled,
  onToggleBlack,
  onToggleJoinBar,
  onToggleSkipDeepDives,
  onOpenSlides,
  onOpenSubtitles,
}: ActionRowProps) {
  const subtitles = subtitlesLook(captions);
  return (
    <View testID={talkTestIds.actionRow} style={styles.row}>
      <ActionButton
        testID={talkTestIds.actionSlides}
        label="Slides"
        glyph="▦"
        disabled={disabled}
        onPress={onOpenSlides}
      />
      <ActionButton
        testID={talkTestIds.actionSkipDeepDives}
        label="Skip deep dives"
        glyph="⇥"
        pressed={skipDeepDives}
        disabled={disabled}
        onPress={onToggleSkipDeepDives}
      />
      <ActionButton
        testID={talkTestIds.actionBlack}
        label="Blackout"
        glyph="■"
        pressed={black}
        disabled={disabled}
        onPress={onToggleBlack}
      />
      <ActionButton
        testID={talkTestIds.actionJoinCode}
        label="Join code"
        glyph="#"
        pressed={joinBar}
        disabled={disabled}
        onPress={onToggleJoinBar}
      />
      <ActionButton
        testID={talkTestIds.actionSubtitles}
        label={subtitles.label}
        name={subtitles.name}
        glyph="CC"
        tint={subtitles.tint}
        disabled={disabled}
        onPress={onOpenSubtitles}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: space.xs,
    paddingHorizontal: space.md,
    paddingBottom: space.md,
  },
  button: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingVertical: space.sm,
    paddingHorizontal: 2,
  },
  glyph: { fontSize: 14, fontWeight: '700' },
  label: { fontSize: 10, fontWeight: '600', textAlign: 'center' },
  disabled: { opacity: 0.4 },
});
