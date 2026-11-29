import { Stack } from 'expo-router';
import { useEffect } from 'react';
import { useLiveSpeechServices } from '../../src/liveSpeech/services';
import { screenTitles } from '../../src/screenTitles';
import { AccountButton } from '../../src/screens/talks/AccountButton';

// The signed-in routes. The root layout gates this group on the device session; Account opens as a sheet,
// from the button in the Talks header.
export default function SignedInLayout() {
  const { modelStore } = useLiveSpeechServices();
  // Once at app start: read the speech-model manifest and pick up downloads that were waiting for Wi-Fi.
  useEffect(() => {
    void modelStore.refresh().catch(() => undefined);
  }, [modelStore]);
  return (
    <Stack>
      <Stack.Screen
        name="talks"
        options={{ title: screenTitles.talks, headerRight: () => <AccountButton /> }}
      />
      <Stack.Screen name="talk/[id]" options={{ title: screenTitles.talk }} />
      <Stack.Screen
        name="account"
        options={{ title: screenTitles.account, presentation: 'formSheet' }}
      />
    </Stack>
  );
}
