import { Stack } from 'expo-router';
import { screenTitles } from '../../src/screenTitles';

// The signed-in routes. The root layout gates this group on the device session; Account opens as a sheet.
export default function SignedInLayout() {
  return (
    <Stack>
      <Stack.Screen name="talks" options={{ title: screenTitles.talks }} />
      <Stack.Screen name="talk/[id]" options={{ title: screenTitles.talk }} />
      <Stack.Screen
        name="account"
        options={{ title: screenTitles.account, presentation: 'formSheet' }}
      />
    </Stack>
  );
}
