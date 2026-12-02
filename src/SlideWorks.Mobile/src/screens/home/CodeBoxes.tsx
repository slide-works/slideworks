import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme, type Theme } from '../../theme';
import { joinCardTestIds } from './joinTestIds';

export const CODE_LENGTH = 6;

// The six code boxes; the next empty one is outlined in the accent. A screen reader hears them as one element.
export function CodeBoxes({ code, onPress }: { code: string; onPress?: () => void }) {
  const styles = stylesFor(useTheme());
  const spoken = code === '' ? 'empty' : code.split('').join(' ');
  return (
    <Pressable
      testID={joinCardTestIds.code}
      accessible
      accessibilityRole={onPress ? 'button' : undefined}
      onPress={onPress}
      accessibilityLabel={`Join code, ${spoken}, ${code.length} of ${CODE_LENGTH} digits`}
      style={styles.row}
    >
      {Array.from({ length: CODE_LENGTH }, (_, index) => (
        <View
          key={index}
          testID={joinCardTestIds.box(index)}
          style={[styles.box, index === 2 && styles.gap, index === code.length && styles.current]}
        >
          <Text style={styles.digit}>{code[index] ?? ''}</Text>
        </View>
      ))}
    </Pressable>
  );
}

function stylesFor({ colors, space, radius, type, fonts }: Theme) {
  return StyleSheet.create({
    row: { flexDirection: 'row', gap: space.xs },
    box: {
      flex: 1,
      height: 52,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    gap: { marginRight: space.xs },
    current: { borderColor: colors.accent, borderWidth: 2 },
    digit: { ...type.heading, fontFamily: fonts.mono, color: colors.text },
  });
}
