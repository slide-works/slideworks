import { Pressable, StyleSheet, Text, View } from 'react-native';
import { radius, space, useTheme } from '../../../theme';
import { talkTestIds } from '../testIds';
import type { ResumeBannerProps } from './props';

// Shown after the speaker left the app and subtitles stopped. Resume does nothing while another phone holds control.
export function ResumeBanner({ disabled, onResume }: ResumeBannerProps) {
  const { colors } = useTheme();
  return (
    <View
      testID={talkTestIds.resumeBanner}
      style={[styles.banner, { backgroundColor: colors.surface, borderColor: colors.border }]}
    >
      <Text style={[styles.text, { color: colors.text }]}>
        Subtitles stopped when you left SlideWorks.
      </Text>
      <Pressable
        testID={talkTestIds.resumeBannerButton}
        accessibilityRole="button"
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={onResume}
        style={[styles.button, { backgroundColor: colors.accent }, disabled && styles.disabled]}
      >
        <Text style={[styles.buttonText, { color: colors.onAccent }]}>Resume</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
    borderWidth: 1,
    borderRadius: radius.md,
    marginHorizontal: space.md,
    padding: space.sm,
  },
  text: { flex: 1, fontSize: 13 },
  button: { borderRadius: radius.pill, paddingHorizontal: space.md, paddingVertical: space.xs },
  buttonText: { fontSize: 12, fontWeight: '700' },
  disabled: { opacity: 0.5 },
});
