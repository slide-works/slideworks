import { useLocalSearchParams } from 'expo-router';
import { LiveSpeech } from '../../modules/live-speech';
import { GuestScreen } from '../../src/screens/guest/GuestScreen';

export default function Join() {
  const { code, server } = useLocalSearchParams<{ code: string; server?: string }>();
  // TODO: pass the WebView's sink once it is in the app.
  return (
    <GuestScreen code={code} server={server} liveSpeech={LiveSpeech} postToPage={() => undefined} />
  );
}
