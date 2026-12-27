import { createContext, useContext } from 'react';
import type { PollControlView } from '../types';

// The things a presenter does to a poll (V4), each one poll route: open, close, reveal, show answer, new round, and add
// 10 seconds to a round with a time limit.
export type PollAction = 'open' | 'close' | 'reveal' | 'showAnswer' | 'newRound' | 'addTime';

// What the poll panel (presenter window) and the poll strip (phone remote) read (SW-6 V8). Frozen after wave 0.1: the
// real provider (PollControlLive) and the fixture provider (PollControlFixture) both give this shape.
export type PollControlValue = {
  // The poll on the presenter's slide, or null when that slide has no poll or it hasn't been read yet.
  control: PollControlView | null;
  // Each sends its route and settles once the answer is in. A refused or failed call never rejects: it sets error.
  open(): Promise<void>;
  close(): Promise<void>;
  reveal(): Promise<void>;
  showAnswer(): Promise<void>;
  newRound(): Promise<void>;
  addTime(): Promise<void>;
  // The message for the last refused or failed call ("not_live" shown as words), or null. Cleared by the next call.
  error: string | null;
};

// A provider's value, stamped with the deck it is for.
export type PollControlSource = { deckId: string; value: PollControlValue };

export const PollControlContext = createContext<PollControlSource | null>(null);

// Sends a call of another route that answers with the slide's view, for the quiz's controls (SW-11), which share the
// view, the message and the reading again with the poll's: `slide` is the slide it is about, and `failed` gives the
// message for a call that failed, or null when the failure says nothing to the presenter. Either way the view is read
// again after a failure. Resolves to whether the call answered with a view.
export type PollControlSend = (
  slide: number,
  call: () => Promise<PollControlView>,
  failed: (failure: unknown) => string | null,
) => Promise<boolean>;

// Given by PollControlLive only.
export const PollControlSendContext = createContext<PollControlSend | null>(null);

// The presenter's poll controls for deckId. Only under a PollControlLive or PollControlFixture for that deck: anywhere
// else is a wiring mistake, so it throws rather than draw controls that do nothing.
export function usePollControl(deckId: string): PollControlValue {
  const source = useContext(PollControlContext);
  if (source === null) throw new Error('usePollControl needs a poll control provider');
  if (source.deckId !== deckId)
    throw new Error(`usePollControl(${deckId}) is under the provider for deck ${source.deckId}`);
  return source.value;
}
