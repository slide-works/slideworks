import { Pressable, StyleSheet, Text, View } from 'react-native';
import { radius, space, useTheme } from '../../../theme';
import { talkTestIds } from '../testIds';
import type { ControlBannerProps } from './props';

// "{name} took control" with a Take control button (D41): another phone holds control, so this one is read-only.
export function ControlBanner({ name, onTakeControl }: ControlBannerProps) {
  const { colors } = useTheme();
  return (
    <View
      testID={talkTestIds.controlBanner}
      style={[styles.banner, { backgroundColor: colors.surface, borderColor: colors.border }]}
    >
      <Text testID={talkTestIds.controlBannerText} style={[styles.text, { color: colors.text }]}>
        {`${name} took control`}
      </Text>
      <Pressable
        testID={talkTestIds.controlBannerTake}
        accessibilityRole="button"
        onPress={onTakeControl}
        style={[styles.button, { backgroundColor: colors.accent }]}
      >
        <Text style={[styles.buttonText, { color: colors.onAccent }]}>Take control</Text>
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
  text: { flex: 1, fontSize: 13, fontWeight: '600' },
  button: { borderRadius: radius.pill, paddingHorizontal: space.md, paddingVertical: space.xs },
  buttonText: { fontSize: 12, fontWeight: '700' },
});
