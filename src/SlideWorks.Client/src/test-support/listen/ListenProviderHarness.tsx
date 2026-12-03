import { useEffect, useMemo, useState, type ReactNode } from 'react';
import '../../api/client'; // configures the web platform, so choices go to localStorage as on the page
import type { CaptionSource } from '../../captions/captionFeed';
import { GuestLanguageContext } from '../../guest/language/GuestLanguageContext';
import { ListenProvider } from '../../guest/listen/ListenProvider';
import { ListenSheet } from '../../guest/listen/ListenSheet';
import { useListen } from '../../guest/listen/useListen';
import type { WebVoice } from '../../guest/listen/types';
import { FakeSpeechEngine } from './FakeSpeechEngine';

declare global {
  interface Window {
    // The engine under the provider: the test sets voiceList (what the phone has now) and reads voicesCalls.
    __listenEngine?: FakeSpeechEngine;
  }
}

function Opener(): ReactNode {
  const { open } = useListen();
  return (
    <button data-testid="harness-open" onClick={open}>
      open
    </button>
  );
}

// The real ListenProvider over a FakeSpeechEngine held on window.__listenEngine, with the sheet closed until the test clicks harness-open. The
// engine is the only fake.
export function ListenProviderHarness({
  language,
  voices,
}: {
  language: string;
  voices: WebVoice[];
}): ReactNode {
  const [engine] = useState(() => {
    const fake = new FakeSpeechEngine();
    fake.voiceList = voices;
    return fake;
  });
  useEffect(() => {
    window.__listenEngine = engine;
  }, [engine]);
  const captions = useMemo<CaptionSource>(
    () => ({ subscribe: () => () => undefined, latestState: null }),
    [],
  );
  return (
    <GuestLanguageContext value={language}>
      <ListenProvider
        captions={captions}
        setListening={() => Promise.resolve()}
        audienceStatus="live"
        speakerName="Sam Rivera"
        engine={engine}
      >
        <Opener />
        <ListenSheet placement="bottom" />
      </ListenProvider>
    </GuestLanguageContext>
  );
}
