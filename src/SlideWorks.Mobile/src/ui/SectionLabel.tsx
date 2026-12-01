import { Text } from 'react-native';
import { useTheme } from '../theme';

export type SectionLabelProps = { children: string; testID?: string };

// The uppercase micro label over a section, such as "Listening for" or "Presenting now".
export function SectionLabel({ children, testID }: SectionLabelProps) {
  const { colors, type } = useTheme();
  return (
    <Text testID={testID} accessibilityRole="header" style={[type.label, { color: colors.muted }]}>
      {children}
    </Text>
  );
}
