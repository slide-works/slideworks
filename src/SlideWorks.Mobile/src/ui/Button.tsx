import { Pressable, Text } from 'react-native';
import { useTheme, type Colors } from '../theme';

export type ButtonVariant = 'primary' | 'subtitles' | 'paused' | 'outline' | 'light';
export type ButtonProps = {
  label: string;
  onPress: () => void;
  /** Default primary. */
  variant?: ButtonVariant;
  /** A leading glyph, such as "▶" or "G". */
  glyph?: string;
  disabled?: boolean;
  testID?: string;
};

const fills: Record<ButtonVariant, [keyof Colors | null, keyof Colors]> = {
  primary: ['primary', 'onPrimary'],
  subtitles: ['subtitles', 'onSubtitles'],
  paused: ['paused', 'onPaused'],
  outline: [null, 'text'],
  light: ['light', 'onLight'],
};

// A full-width 48 dp button (the mockup's .bigbtn and its violet, amber, ghost and white variants).
export function Button({
  label,
  onPress,
  variant = 'primary',
  glyph,
  disabled = false,
  testID,
}: ButtonProps) {
  const { colors, space, radius, type } = useTheme();
  const [fill, ink] = fills[variant];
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
        justifyContent: 'center',
        gap: space.xs,
        minHeight: 48,
        paddingHorizontal: space.sm,
        borderRadius: radius.md,
        backgroundColor: fill ? colors[fill] : 'transparent',
        borderWidth: fill ? 0 : 1,
        borderColor: colors.border,
        opacity: disabled ? 0.45 : pressed ? 0.8 : 1,
      })}
    >
      <Text style={[type.body, { fontWeight: '700', color: colors[ink] }]}>
        {glyph === undefined ? label : `${glyph}  ${label}`}
      </Text>
    </Pressable>
  );
}
