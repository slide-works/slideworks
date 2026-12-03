import { useLocalSearchParams } from 'expo-router';
import { GuestScreen } from '../../src/screens/guest/GuestScreen';

export default function Join() {
  const { code, server } = useLocalSearchParams<{ code: string; server?: string }>();
  // TODO: pass the live-speech native module and the WebView's sink once they are in the app.
  return <GuestScreen code={code} server={server} liveSpeech={null} postToPage={() => undefined} />;
}
