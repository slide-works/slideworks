import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme, type Theme } from '../../../theme';
import { talkTestIds } from '../testIds';
import type { NavButtonsProps } from './props';

// Previous (a square outline) and Next (wide, accent, under the thumb). Disabled ones are dimmed, and all are
// disabled while another phone holds control.
export function NavButtons({ canBack, canForward, disabled, onBack, onForward }: NavButtonsProps) {
  const styles = stylesFor(useTheme());
  const back = disabled || !canBack;
  const forward = disabled || !canForward;
  return (
    <View testID={talkTestIds.navButtons} style={styles.row}>
      <Pressable
        testID={talkTestIds.navBack}
        accessibilityRole="button"
        accessibilityLabel="Previous"
        accessibilityState={{ disabled: back }}
        disabled={back}
        onPress={onBack}
        style={[styles.back, back && styles.off]}
      >
        <Text style={styles.backText}>‹</Text>
      </Pressable>
      <Pressable
        testID={talkTestIds.navForward}
        accessibilityRole="button"
        accessibilityLabel="Next"
        accessibilityState={{ disabled: forward }}
        disabled={forward}
        onPress={onForward}
        style={[styles.forward, forward && styles.off]}
      >
        <Text style={styles.forwardText}>Next</Text>
      </Pressable>
    </View>
  );
}

function stylesFor({ colors, space, radius, type }: Theme) {
  return StyleSheet.create({
    row: { flexDirection: 'row', gap: space.sm },
    back: {
      width: 56,
      height: 56,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.raised,
    },
    backText: { ...type.title, color: colors.text },
    forward: {
      flex: 1,
      height: 56,
      borderRadius: radius.md,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    forwardText: { ...type.heading, color: colors.onPrimary },
    off: { opacity: 0.4 },
  });
}
