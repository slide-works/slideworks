import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { useLayoutSize } from '../src/layout/useLayoutSize';
import { useLiveSpeechServices } from '../src/liveSpeech/services';
import { AppRuntimeContext, startAppRuntime } from '../src/platform/appRuntime';
import { PERSIST_MAX_AGE_MS } from '../src/queries/queryClient';
import { screenTitles } from '../src/screenTitles';
import { useTheme } from '../src/theme';

// The root: starts the app runtime (platform, stores, query client) before anything renders or fetches, and gates
// routes on the device session. Home and Join never need one; Sign in shows only when signed out. Home draws its
// own heading, so it has no header; the other titles are in screenTitles. Every header is dark (D3): the screen's
// background, white title and back arrow, no shadow.
export default function RootLayout() {
  const [runtime] = useState(startAppRuntime);
  const { signedIn } = useSyncExternalStore(runtime.session.subscribe, runtime.session.snapshot);
  const { colors } = useTheme();
  const { unfolded } = useLayoutSize();
  const { modelStore } = useLiveSpeechServices();
  // Once per signed-in app run (D12): read the speech-model manifest and pick up downloads that were waiting for Wi-Fi.
  useEffect(() => {
    if (signedIn) void modelStore.refresh().catch(() => undefined);
  }, [signedIn, modelStore]);

  return (
    <AppRuntimeContext.Provider value={runtime}>
      <PersistQueryClientProvider
        client={runtime.queryClient}
        persistOptions={{ persister: runtime.persister, maxAge: PERSIST_MAX_AGE_MS }}
      >
        <StatusBar style="light" />
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: colors.background },
            headerTintColor: colors.text,
            headerShadowVisible: false,
            contentStyle: { backgroundColor: colors.background },
            // On an unfolded screen every screen follows the device (D5). Phones and cover screens stay upright, except
            // the guest screen, which unlocks rotation itself (D26).
            orientation: unfolded ? 'default' : 'portrait_up',
          }}
        >
          <Stack.Screen name="index" options={{ headerShown: false }} />
          {/* The guest page fills the screen (the WebView is the whole design), so no native header here. */}
          <Stack.Screen
            name="join/[code]"
            options={{ title: screenTitles.join, headerShown: false }}
          />
          <Stack.Screen name="scan" options={{ title: screenTitles.scanJoin }} />
          <Stack.Protected guard={!signedIn}>
            <Stack.Screen name="sign-in" options={{ title: screenTitles.signIn }} />
          </Stack.Protected>
          <Stack.Protected guard={signedIn}>
            <Stack.Screen name="(signed-in)" options={{ headerShown: false }} />
          </Stack.Protected>
        </Stack>
      </PersistQueryClientProvider>
    </AppRuntimeContext.Provider>
  );
}
