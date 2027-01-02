import { useState } from 'react';
import { getTalk } from './api';
import type { TalkView } from './types';
import { useResultsRead } from './useResultsRead';

// One talk of the deck; `talkId` is null until the list gives one. `readAt` counts the answers accepted.
export function useTalk(deckId: string, talkId: string | null, onEnded: () => void) {
  const read = useResultsRead<TalkView>(`${deckId}/${talkId ?? ''}`, () =>
    talkId === null ? new Promise<never>(() => undefined) : getTalk(deckId, talkId),
  );
  const value = read.state === 'loaded' ? read.value : null;
  const [accepted, setAccepted] = useState<{ value: TalkView | null; readAt: number }>({
    value: null,
    readAt: 0,
  });
  if (value !== null && value !== accepted.value)
    setAccepted({ value, readAt: accepted.readAt + 1 });

  // TODO: reads once. A running talk is to be read again, calling onEnded once when it has ended.
  void onEnded;

  return { ...read, readAt: accepted.readAt };
}
