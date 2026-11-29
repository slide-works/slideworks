import { useLocalSearchParams } from 'expo-router';
import { LiveSpeechProviders } from '../../../src/liveSpeech/LiveSpeechProviders';
import { SpeakerScreen } from '../../../src/screens/talk/SpeakerScreen';

export default function Talk() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <LiveSpeechProviders>
      <SpeakerScreen deckId={id} />
    </LiveSpeechProviders>
  );
}
