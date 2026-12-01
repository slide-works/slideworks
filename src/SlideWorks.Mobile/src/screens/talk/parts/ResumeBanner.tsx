import { Pressable, StyleSheet, Text, View } from 'react-native';
import { radius, space, type, useTheme } from '../../../theme';
import { talkTestIds } from '../testIds';
import type { ResumeBannerProps } from './props';

// An amber banner, shown after the speaker left the app and subtitles stopped. Resume does nothing while another phone holds control.
export function ResumeBanner({ disabled, onResume }: ResumeBannerProps) {
  const { colors } = useTheme();
  return (
    <View
      testID={talkTestIds.resumeBanner}
      style={[styles.banner, { backgroundColor: colors.paused, borderColor: colors.paused }]}
    >
      <Text style={[styles.text, { color: colors.onPaused }]}>
        Subtitles stopped when you left SlideWorks.
      </Text>
      <Pressable
        testID={talkTestIds.resumeBannerButton}
        accessibilityRole="button"
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={onResume}
        style={[styles.button, { backgroundColor: colors.onPaused }, disabled && styles.disabled]}
      >
        <Text style={[styles.buttonText, { color: colors.paused }]}>Resume</Text>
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
    padding: space.sm,
  },
  text: { ...type.small, flex: 1, fontWeight: '600' },
  button: { borderRadius: radius.pill, paddingHorizontal: space.md, paddingVertical: space.xs },
  buttonText: { ...type.small, fontWeight: '700' },
  disabled: { opacity: 0.5 },
});
