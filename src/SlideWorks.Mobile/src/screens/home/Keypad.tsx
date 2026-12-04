import { Pressable, StyleSheet, Text, View } from 'react-native';
import { KEYPAD_KEY_COMPACT } from '@slideworks/core/layout/foldLayout';
import { useLayoutSize } from '../../layout/useLayoutSize';
import { useTheme, type Theme } from '../../theme';
import { joinCardTestIds } from './joinTestIds';

const ROWS = [
  [1, 2, 3],
  [4, 5, 6],
  [7, 8, 9],
  ['gap', 0, 'delete'],
] as const;

const KEY_HEIGHT = 52;

type KeypadProps = { onDigit: (digit: number) => void; onDelete: () => void };

// The in-app numeric keypad (the system keyboard is not used).
// Short phones and covers (not unfolded screens) get compact keys so Presenting? stays on screen (D7).
export function Keypad({ onDigit, onDelete }: KeypadProps) {
  const { short, unfolded } = useLayoutSize();
  const styles = stylesFor(useTheme(), short && !unfolded ? KEYPAD_KEY_COMPACT : KEY_HEIGHT);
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

function stylesFor({ colors, space, radius, type }: Theme, keyHeight: number) {
  return StyleSheet.create({
    pad: { gap: space.xs },
    row: { flexDirection: 'row', gap: space.xs },
    key: { flex: 1, height: keyHeight, alignItems: 'center', justifyContent: 'center' },
    solid: { borderRadius: radius.md, backgroundColor: colors.raised },
    pressed: { backgroundColor: colors.border },
    label: { ...type.heading, color: colors.text },
  });
}
