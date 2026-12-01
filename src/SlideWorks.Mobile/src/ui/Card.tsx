import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '../theme';

export type CardProps = { children?: ReactNode; style?: StyleProp<ViewStyle>; testID?: string };

// A raised, rounded panel on the night background (the mockup's .talk card).
export function Card({ children, style, testID }: CardProps) {
  const { colors, space, radius } = useTheme();
  return (
    <View
      testID={testID}
      style={[
        {
          backgroundColor: colors.raised,
          borderRadius: radius.lg,
          padding: space.sm,
          gap: space.xs,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}
