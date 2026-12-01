import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTheme } from '../theme';

export type ListRowProps = {
  title: string;
  detail?: string;
  onPress: () => void;
  /** Drawn before the chevron, such as a Pill. */
  accessory?: ReactNode;
  disabled?: boolean;
  testID?: string;
};

// A pressable row: title, optional detail under it, an optional right accessory and a chevron (the mockup's .setrow).
export function ListRow({
  title,
  detail,
  onPress,
  accessory,
  disabled = false,
  testID,
}: ListRowProps) {
  const { colors, space, radius, type } = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.sm,
        minHeight: 56,
        paddingHorizontal: space.sm,
        paddingVertical: space.xs,
        borderRadius: radius.md,
        backgroundColor: pressed ? colors.border : colors.raised,
        opacity: disabled ? 0.5 : 1,
      })}
    >
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[type.body, { color: colors.text, fontWeight: '600' }]}>{title}</Text>
        {detail !== undefined && (
          <Text style={[type.small, { color: colors.muted }]}>{detail}</Text>
        )}
      </View>
      {accessory}
      <Text style={[type.heading, { color: colors.muted }]}>›</Text>
    </Pressable>
  );
}
