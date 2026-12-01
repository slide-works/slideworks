import { Stack } from 'expo-router';
import { screenTitles } from '../../src/screenTitles';
import { useTheme } from '../../src/theme';

// The signed-in routes. The root layout gates this group on the device session; Account opens as a sheet,
// from the name on Home.
export default function SignedInLayout() {
  const { colors } = useTheme();
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.background },
        headerTintColor: colors.text,
        headerShadowVisible: false,
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      {/* Talks only redirects to Home, which draws its own top (D2, D3). */}
      <Stack.Screen name="talks" options={{ headerShown: false }} />
      {/* Speaker mode draws its own top (D3). */}
      <Stack.Screen name="talk/[id]" options={{ title: screenTitles.talk, headerShown: false }} />
      <Stack.Screen
        name="account"
        options={{ title: screenTitles.account, presentation: 'formSheet' }}
      />
    </Stack>
  );
}
