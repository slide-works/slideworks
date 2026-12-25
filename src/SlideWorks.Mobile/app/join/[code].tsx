import { useLocalSearchParams, useNavigation } from 'expo-router';
import { useState } from 'react';
import { LiveSpeech } from '../../modules/live-speech';
import { createPageSink } from '../../src/screens/guest/GuestPageView';
import { GuestScreen } from '../../src/screens/guest/GuestScreen';
import { useGuestImmersion } from '../../src/screens/guest/useGuestImmersion';

export default function Join() {
  const { code, server } = useLocalSearchParams<{ code: string; server?: string }>();
  // The WebView registers itself with the sink; the listening controller and the relay post through it.
  const [sink] = useState(createPageSink);
  // Rotation is unlocked for this screen only (D26); the root layout keeps the others upright.
  const immersive = useGuestImmersion(useNavigation());
  return (
    <GuestScreen
      code={code}
      server={server}
      liveSpeech={LiveSpeech}
      sink={sink}
      immersive={immersive}
    />
  );
}
