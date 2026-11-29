import { Stack } from 'expo-router';
import { SpeechModelsScreen } from '../../src/screens/speechModels/SpeechModelsScreen';
import { screenTitles } from '../../src/screenTitles';

export default function SpeechModels() {
  return (
    <>
      <Stack.Screen options={{ title: screenTitles.speechModels }} />
      <SpeechModelsScreen />
    </>
  );
}
