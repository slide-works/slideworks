import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme, type Theme } from '../../../theme';
import { talkTestIds } from '../testIds';
import type { NavButtonsProps } from './props';

// Previous (small) and Next (large, under the thumb). Disabled while another phone holds control.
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

function stylesFor({ colors, space }: Theme) {
  return StyleSheet.create({
    row: { flexDirection: 'row', gap: space.sm, paddingHorizontal: space.md, paddingTop: space.sm },
    back: {
      width: 76,
      height: 56,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.chip,
    },
    backText: { color: colors.text, fontSize: 28 },
    forward: {
      flex: 1,
      height: 56,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.accent,
    },
    forwardText: { color: colors.onAccent, fontSize: 16, fontWeight: '600' },
    off: { opacity: 0.4 },
  });
}
