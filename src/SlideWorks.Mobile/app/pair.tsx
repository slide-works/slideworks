import { Stack } from 'expo-router';
import { PairScreen } from '../src/screens/pair/PairScreen';
import { screenTitles } from '../src/screenTitles';

export default function Pair() {
  return (
    <>
      <Stack.Screen options={{ title: screenTitles.pair }} />
      <PairScreen />
    </>
  );
}
