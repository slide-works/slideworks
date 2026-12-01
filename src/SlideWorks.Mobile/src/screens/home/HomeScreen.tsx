import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { links } from '../../links';
import { useSession } from '../../platform/appRuntime';
import { useTheme, type Theme } from '../../theme';
import { JoinCard } from './JoinCard';
import { homeTestIds } from './testIds';

// Home: the Join a talk card, and Sign in, or Talks once signed in.
// TODO: the mockup's signed-in Home (Presenting now, Speech models) replaces the Sign in / Talks buttons.
export function HomeScreen() {
  const styles = stylesFor(useTheme());
  const { signedIn } = useSession();

  return (
    <View testID={homeTestIds.root} style={styles.screen}>
      <Text style={styles.heading}>Join a talk</Text>
      <JoinCard />
      {signedIn ? (
        <Pressable
          testID={homeTestIds.talks}
          accessibilityRole="button"
          style={styles.secondary}
          onPress={() => router.push(links.talks())}
        >
          <Text style={styles.secondaryText}>Talks</Text>
        </Pressable>
      ) : (
        <Pressable
          testID={homeTestIds.signIn}
          accessibilityRole="button"
          style={styles.secondary}
          onPress={() => router.push(links.signIn())}
        >
          <Text style={styles.secondaryText}>Sign in</Text>
        </Pressable>
      )}
    </View>
  );
}

function stylesFor({ colors, space, radius }: Theme) {
  return StyleSheet.create({
    screen: { flex: 1, padding: space.lg, gap: space.md, backgroundColor: colors.background },
    heading: { fontSize: 24, fontWeight: '700', color: colors.text },
    secondary: {
      borderRadius: radius.md,
      padding: space.md,
      alignItems: 'center',
      borderWidth: 1,
      borderColor: colors.border,
    },
    secondaryText: { fontWeight: '600', color: colors.text },
  });
}
