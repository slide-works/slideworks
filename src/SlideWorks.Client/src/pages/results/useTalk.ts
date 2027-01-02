import { useEffect, useRef, useState } from 'react';
import { getTalk } from './api';
import type { TalkView } from './types';
import { useResultsRead } from './useResultsRead';

// How long after an answer a running talk is read again (SW-12 K11).
const REFRESH_MS = 10_000;

// One talk of the deck; `talkId` is null until the list gives one. `readAt` counts the answers accepted. A running talk
// is read again 10 seconds after each answer, while the tab shows. `onEnded` is called when it has ended.
export function useTalk(deckId: string, talkId: string | null, onEnded: () => void) {
  const key = `${deckId}/${talkId ?? ''}`;
  // The request on its way, so there is never a second one.
  const pending = useRef<object | null>(null);
  // Goes up with each request that came back, failed ones too: the wait for the next one starts then.
  const [settled, setSettled] = useState(0);
  const read = useResultsRead<TalkView>(key, () => {
    if (talkId === null) return new Promise<never>(() => undefined);
    const request = getTalk(deckId, talkId);
    pending.current = request;
    const done = () => {
      if (pending.current !== request) return;
      pending.current = null;
      setSettled((n) => n + 1);
    };
    void request.then(done, done);
    return request;
  });
  const { retry } = read;
  const value = read.state === 'loaded' ? read.value : null;
  const [accepted, setAccepted] = useState<{ value: TalkView | null; readAt: number }>({
    value: null,
    readAt: 0,
  });
  if (value !== null && value !== accepted.value)
    setAccepted({ value, readAt: accepted.readAt + 1 });

  const live = value?.live === true;
  useEffect(() => {
    if (!live) return;
    let timer: number | undefined;
    const readAgain = () => {
      if (document.visibilityState !== 'visible' || pending.current !== null) return;
      // Taken until the request itself is there.
      pending.current = {};
      retry();
    };
    const shown = () => {
      window.clearTimeout(timer);
      readAgain();
    };
    if (document.visibilityState === 'visible' && pending.current === null)
      timer = window.setTimeout(readAgain, REFRESH_MS);
    document.addEventListener('visibilitychange', shown);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', shown);
    };
  }, [live, key, settled, retry]);

  // The talk last seen running: it has ended when it is read as not running.
  const running = useRef<string | null>(null);
  useEffect(() => {
    if (value === null) return;
    if (value.live) running.current = key;
    else if (running.current === key) {
      running.current = null;
      onEnded();
    }
  }, [key, value, onEnded]);

  return { ...read, readAt: accepted.readAt };
}
