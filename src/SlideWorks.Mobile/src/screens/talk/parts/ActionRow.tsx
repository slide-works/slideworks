import { Pressable, StyleSheet, Text, View } from 'react-native';
import { radius, space, type, useTheme, type Colors } from '../../../theme';
import { talkTestIds } from '../testIds';
import type { ActionRowProps } from './props';

type CaptionsState = ActionRowProps['captions'];
type Look = { label: string; name: string; tone: 'subtitles' | 'paused' | 'offline' | null };

// The Subtitles button's label (L12) and tone: dashed when off or needing setup, purple Live (also while starting),
// amber Paused and orange Offline.
function subtitlesLook(state: CaptionsState): Look {
  switch (state) {
    case 'live':
      return { label: 'Live', name: 'Subtitles · Live', tone: 'subtitles' };
    case 'starting':
      return { label: 'Live', name: 'Subtitles · Starting', tone: 'subtitles' };
    case 'paused':
      return { label: 'Paused', name: 'Subtitles · Paused', tone: 'paused' };
    case 'offline':
      return { label: 'Offline', name: 'Subtitles · Offline', tone: 'offline' };
    case 'off':
      return { label: 'Subtitles', name: 'Subtitles · Off', tone: null };
    case 'needsSetup':
      return { label: 'Subtitles', name: 'Subtitles · Needs setup', tone: null };
  }
}

// The fill and ink of a tone: purple and amber are filled, orange is outlined on the raised card.
function paint(colors: Colors, tone: Look['tone']) {
  switch (tone) {
    case 'subtitles':
      return { fill: colors.subtitles, ink: colors.onSubtitles, edge: colors.subtitles };
    case 'paused':
      return { fill: colors.paused, ink: colors.onPaused, edge: colors.paused };
    case 'offline':
      return { fill: colors.raised, ink: colors.offline, edge: colors.offline };
    case null:
      return null;
  }
}

type ButtonProps = {
  testID: string;
  label: string;
  name?: string;
  glyph: string;
  pressed?: boolean;
  tone?: Look['tone'];
  disabled: boolean;
  onPress(): void;
};

function ActionButton({
  testID,
  label,
  name,
  glyph,
  pressed,
  tone,
  disabled,
  onPress,
}: ButtonProps) {
  const { colors } = useTheme();
  const tinted = paint(colors, tone ?? null);
  const on = Boolean(pressed) || tinted !== null;
  const fill = tinted?.fill ?? colors.raised;
  const ink = tinted?.ink ?? (pressed ? colors.accent : colors.muted);
  // Off is dashed, as the mockup's dashed Subtitles bar; a pressed toggle takes the accent edge.
  const edge = tinted?.edge ?? (pressed ? colors.accent : colors.border);
  const dashed = tone === null;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={name ?? label}
      accessibilityState={{ disabled, selected: on }}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.button,
        { backgroundColor: fill, borderColor: edge, borderStyle: dashed ? 'dashed' : 'solid' },
        disabled && styles.disabled,
      ]}
    >
      <Text style={[styles.glyph, { color: ink }]}>{glyph}</Text>
      <Text style={[styles.label, { color: ink }]}>{label}</Text>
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
        tone={subtitles.tone}
        disabled={disabled}
        onPress={onOpenSubtitles}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.xs },
  button: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    minHeight: 56,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingVertical: space.xs,
    paddingHorizontal: 2,
  },
  glyph: { ...type.small, fontWeight: '700' },
  label: { ...type.label, letterSpacing: 0, textAlign: 'center', textTransform: 'none' },
  disabled: { opacity: 0.4 },
});
