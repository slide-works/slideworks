import { Stack } from 'expo-router';
import { useEffect } from 'react';
import { useLiveSpeechServices } from '../../src/liveSpeech/services';
import { screenTitles } from '../../src/screenTitles';
import { useTheme } from '../../src/theme';

// The signed-in routes. The root layout gates this group on the device session; Account opens as a sheet,
// from the name on Home.
export default function SignedInLayout() {
  const { modelStore } = useLiveSpeechServices();
  const { colors } = useTheme();
  // Once at app start: read the speech-model manifest and pick up downloads that were waiting for Wi-Fi.
  useEffect(() => {
    void modelStore.refresh().catch(() => undefined);
  }, [modelStore]);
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
