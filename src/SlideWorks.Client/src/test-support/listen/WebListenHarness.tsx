import { useMemo, useState, type ReactNode } from 'react';
import { useCaptionFeed, type CaptionSource } from '../../captions/captionFeed';
import type { AudienceEvent } from '../../guest/audienceEvents';
import { SubtitleStrip } from '../../guest/captions/SubtitleStrip';
import { GuestLanguageContext } from '../../guest/language/GuestLanguageContext';
import { ListenProvider } from '../../guest/listen/ListenProvider';
import { useListen } from '../../guest/listen/useListen';
import { captionsState } from '../fixtures/captions';
import { FakeScreenLock } from './FakeScreenLock';
import { FakeSpeechEngine } from './FakeSpeechEngine';

// What a browser test reads and drives on `window.__listenTest`: the fake seams and the hub calls the page made.
export type ListenTestHandle = {
  engine: FakeSpeechEngine;
  lock: FakeScreenLock;
  setListeningCalls: boolean[];
  emit(event: AudienceEvent): void;
};

const LIVE = captionsState('pausedLeftApp', { state: 'live', pausedBy: null, listening: ['en'] });

function Strip({ captions }: { captions: CaptionSource }): ReactNode {
  const feed = useCaptionFeed(captions);
  const listen = useListen();
  return (
    <>
      <button type="button" data-testid="harness-open" onClick={listen.open}>
        open
      </button>
      <button
        type="button"
        data-testid="harness-start"
        onClick={() => listen.start({ voiceId: 'th1', rate: 1, zhHant: null })}
      >
        start
      </button>
      <output data-testid="harness-status">{listen.status}</output>
      <SubtitleStrip feed={feed} hidden={false} onHide={() => undefined} onShow={() => undefined} />
    </>
  );
}

// The real ListenProvider and the real subtitle strip, with the speech engine, the screen lock and the hub call
// replaced by recording fakes, under the CT router. The page has no app bridge here, so the provider listens itself.
export function WebListenHarness(): ReactNode {
  const [handle] = useState<ListenTestHandle>(() => {
    const handlers = new Set<(event: AudienceEvent) => void>();
    const engine = new FakeSpeechEngine();
    engine.voiceList = [{ id: 'th1', name: 'Kanya', lang: 'th-TH', local: true }];
    const made: ListenTestHandle & { handlers: typeof handlers } = {
      engine,
      lock: new FakeScreenLock(),
      setListeningCalls: [],
      handlers,
      emit: (event) => handlers.forEach((h) => h(event)),
    };
    (window as unknown as { __listenTest: ListenTestHandle }).__listenTest = made;
    return made;
  });
  const captions = useMemo<CaptionSource>(
    () => ({
      subscribe: (h) => {
        const handlers = (handle as unknown as { handlers: Set<(e: AudienceEvent) => void> })
          .handlers;
        handlers.add(h);
        return () => void handlers.delete(h);
      },
      latestState: LIVE,
    }),
    [handle],
  );
  return (
    <>
      <GuestLanguageContext value="th">
        <ListenProvider
          captions={captions}
          setListening={(listening) => {
            handle.setListeningCalls.push(listening);
            return Promise.resolve();
          }}
          audienceStatus="live"
          speakerName="Sam"
          engine={handle.engine}
          screenLock={handle.lock}
        >
          <Strip captions={captions} />
        </ListenProvider>
      </GuestLanguageContext>
    </>
  );
}
