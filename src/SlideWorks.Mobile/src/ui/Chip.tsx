import { Pressable, Text } from 'react-native';
import { useTheme } from '../theme';

export type ChipProps = {
  label: string;
  on: boolean;
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
};

// An on/off pill: on shows a leading ✓ with the accent outline (the mockup's .langlist .on); disabled keeps its text
// readable and switches to a dashed outline.
export function Chip({ label, on, onPress, disabled = false, testID }: ChipProps) {
  const { colors, space, radius, type } = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        minHeight: 36,
        paddingHorizontal: space.sm,
        borderRadius: radius.pill,
        borderWidth: 1.5,
        borderStyle: disabled ? 'dashed' : 'solid',
        borderColor: on && !disabled ? colors.accent : colors.border,
        backgroundColor: on && !disabled ? colors.raised : 'transparent',
      }}
    >
      <Text
        style={[type.small, { fontWeight: '600', color: disabled ? colors.muted : colors.text }]}
      >
        {on ? `✓ ${label}` : label}
      </Text>
    </Pressable>
  );
}
