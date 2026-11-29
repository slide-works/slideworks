import { router } from 'expo-router';
import { Pressable, Text } from 'react-native';
import { links } from '../../links';
import { screenTitles } from '../../screenTitles';
import { useTheme } from '../../theme';
import { talksTestIds } from './testIds';

// The Talks header's way to the Account sheet (name, server, Sign out). The signed-in layout puts it in headerRight.
export function AccountButton() {
  const { colors, space } = useTheme();
  return (
    <Pressable
      testID={talksTestIds.account}
      accessibilityRole="button"
      accessibilityLabel={screenTitles.account}
      hitSlop={space.sm}
      onPress={() => router.push(links.account())}
    >
      <Text style={{ color: colors.accent, fontSize: 17 }}>{screenTitles.account}</Text>
    </Pressable>
  );
}
