import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme, type Theme } from '../../theme';
import { joinCardTestIds } from './joinTestIds';

const ROWS = [
  [1, 2, 3],
  [4, 5, 6],
  [7, 8, 9],
  ['gap', 0, 'delete'],
] as const;

type KeypadProps = { onDigit: (digit: number) => void; onDelete: () => void };

// The in-app numeric keypad (the system keyboard is not used).
export function Keypad({ onDigit, onDelete }: KeypadProps) {
  const styles = stylesFor(useTheme());
  return (
    <View style={styles.pad}>
      {ROWS.map((row, index) => (
        <View key={index} style={styles.row}>
          {row.map((key) =>
            key === 'gap' ? (
              <View key={key} style={styles.key} />
            ) : (
              <Pressable
                key={key}
                testID={key === 'delete' ? joinCardTestIds.delete : joinCardTestIds.key(key)}
                accessibilityRole="button"
                accessibilityLabel={key === 'delete' ? 'Delete' : String(key)}
                onPress={key === 'delete' ? onDelete : () => onDigit(key)}
                style={({ pressed }) => [styles.key, styles.solid, pressed && styles.pressed]}
              >
                <Text style={styles.label}>{key === 'delete' ? '⌫' : key}</Text>
              </Pressable>
            ),
          )}
        </View>
      ))}
    </View>
  );
}

function stylesFor({ colors, space, radius, type }: Theme) {
  return StyleSheet.create({
    pad: { gap: space.xs },
    row: { flexDirection: 'row', gap: space.xs },
    key: { flex: 1, height: 52, alignItems: 'center', justifyContent: 'center' },
    solid: { borderRadius: radius.md, backgroundColor: colors.raised },
    pressed: { backgroundColor: colors.border },
    label: { ...type.heading, color: colors.text },
  });
}
