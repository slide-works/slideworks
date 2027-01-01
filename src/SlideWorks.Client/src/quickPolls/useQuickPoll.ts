import { createContext, useCallback, useContext, useRef, useState, useEffect } from 'react';
import { useLiveSessionContext } from '../live/LiveSessionProvider';
import type { PollControlSend } from '../polls/presenter/usePollControl';
import type {
  OpenResponseQuickSide,
  QuickOpenControlView,
} from '../openResponses/presenter/useOpenResponseControl';
import type { PollControlView } from '../polls/types';
import type { LayoutName } from '../slides/slots';
import { receivedClock } from '../time/received';
import * as api from './api';
import { isOpenPreset } from './presets';
import { QUICK_POLL_REFUSAL_MESSAGES, quickPollFailed } from './messages';
import type { QuickControl, QuickPollItem, QuickPollView, StartQuickPoll } from './types';

// The presenter's quick poll (SW-619 C3 and C7) in the presenter window and on the phone remote.

// Why Ask the room is off.
export const ASK_OFF = {
  ownQuestion: 'This slide has its own question',
  notLive: 'Go live to ask the room',
  showing: 'A quick poll is showing',
} as const;

// The layouts that ask the room something themselves: a quick poll never goes over one.
const OWN_QUESTION_LAYOUTS: ReadonlySet<LayoutName> = new Set<LayoutName>([
  'poll',
  'scales',
  'ranking',
  'points',
  'grid',
  'guess',
  'pin',
  'quiz',
  'word-cloud',
  'open-text',
]);

export type QuickPollControlView = PollControlView & { quick: QuickControl };

export const quickPollOf = (control: PollControlView | null | undefined) =>
  control?.quick !== undefined && !control.quick.dismissed
    ? (control as QuickPollControlView)
    : null;

// The views a surface holds, by slide, after `view` arrives (C3). A view with a seq no higher than the one held for its
// slide is dropped. Dismissal is for good, by id: a dismissed view removes the view held with that id, whatever slide
// it is under and whatever its seq, and no later view carrying that id is taken. `dismissed` keeps the ids.
export function holdPollView(
  held: ReadonlyMap<number, PollControlView | null>,
  view: PollControlView,
  dismissed: Set<string>,
): ReadonlyMap<number, PollControlView | null> {
  if (view.quick !== undefined) {
    const { id } = view.quick;
    if (view.quick.dismissed) {
      dismissed.add(id);
      const gone = [...held].filter(([, other]) => other?.quick?.id === id);
      if (gone.length === 0) return held;
      const next = new Map(held);
      for (const [slide] of gone) next.set(slide, null);
      return next;
    }
    if (dismissed.has(id)) return held;
  }
  const current = held.get(view.slide);
  if (current != null && view.seq <= current.seq) return held;
  return new Map(held).set(view.slide, view);
}

export type QuickPollStart = Omit<StartQuickPoll, 'slide'>;

export type QuickPollValue = {
  // The current quick poll, when it was asked on the presenter's slide: `control` for the six presets that run a poll's
  // rounds, `open` for a word cloud or short text. At most one of the two is there.
  control: QuickPollControlView | null;
  open: QuickOpenControlView | null;
  // Why Ask the room is off (ASK_OFF), or null when it can start one.
  off: string | null;
  // A call is in flight: another one now does nothing.
  busy: boolean;
  // How many calls have started, hides and restores too, which `busy` leaves out. A page watches it to drop an older
  // message of its own.
  started: number;
  // The message for the last failed call, or for a quick poll that can't be followed. The page draws it; only an open
  // Ask the room menu or sheet draws it instead.
  error: string | null;
  // Forgets the last call's message. An Ask the room menu or sheet calls it as it opens.
  clearError(): void;
  // Each sends its route once and takes the answer. None rejects: a failure sets error and resolves false (save: null).
  // All but start and reveal act on the current one, `control` or `open`; reveal is a poll's alone.
  start(poll: QuickPollStart): Promise<boolean>;
  close(): Promise<boolean>;
  reveal(): Promise<boolean>;
  back(): Promise<boolean>;
  round(): Promise<boolean>;
  size(small: boolean): Promise<boolean>;
  save(question?: string): Promise<QuickPollItem | null>;
  // Hides or restores an entry of `open` by its number, for the round `open` shows. These two don't wait for another
  // call, so several entries can be hidden in a row.
  hide(number: number): Promise<boolean>;
  restore(number: number): Promise<boolean>;
};

export type QuickPollSource = {
  deckId: string;
  value: QuickPollValue;
  // What the calls of an open one share with the poll's: one call at a time, and one error line.
  core: {
    slide: number;
    once<T>(call: () => Promise<T>, otherwise: T): Promise<T>;
    // Counts a call that `once` doesn't send.
    began(): void;
    clearError(): void;
    failed(failure: unknown): void;
    // Reads the slide's poll route again.
    reread(slide: number): void;
    // `start` of a preset with a poll's rounds, which also calls `refused` when it fails.
    start(poll: QuickPollStart, refused: () => void): Promise<boolean>;
  };
};

export const QuickPollContext = createContext<QuickPollSource | null>(null);

// Only under a PollControlLive for deckId.
export function useQuickPoll(deckId: string): QuickPollValue {
  const source = useContext(QuickPollContext);
  if (source === null) throw new Error('useQuickPoll needs a PollControlLive');
  if (source.deckId !== deckId)
    throw new Error(`useQuickPoll(${deckId}) is under the provider for deck ${source.deckId}`);
  return source.value;
}

// The value PollControlLive gives, over its own views: `send` takes an answered view in as it does a poll action's, and
// reads the slide again after a failure; `reread` does that for Save, whose answer is not a view.
export function useQuickPollSource({
  deckId,
  slide,
  layout,
  control,
  readError,
  send,
  reread,
  saved,
}: {
  deckId: string;
  slide: number;
  layout: LayoutName | undefined;
  control: PollControlView | null;
  readError: string | null;
  send: PollControlSend;
  reread(slide: number): void;
  saved(item: QuickPollItem): void;
}): QuickPollSource {
  const session = useLiveSessionContext();
  const sending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [started, setStarted] = useState(0);
  const [error, setError] = useState<{ message: string; aboutTheMove: boolean } | null>(null);
  // A message stays until the next call, or until the presenter moves on from the slide it showed on. A slide_moved
  // refusal can be heard before the new slide is, and is about that move, so it stays across it.
  const [shownAt, setShownAt] = useState(`${deckId}:${slide}`);
  if (shownAt !== `${deckId}:${slide}`) {
    setShownAt(`${deckId}:${slide}`);
    setError((shown) => (shown?.aboutTheMove ? { ...shown, aboutTheMove: false } : null));
  }
  // The slide now, for an answer that comes after the call's render.
  const latestSlide = useRef(slide);
  useEffect(() => {
    latestSlide.current = slide;
  }, [slide]);

  const clearError = useCallback(() => setError(null), []);

  const quick = quickPollOf(control);
  const off =
    layout !== undefined && OWN_QUESTION_LAYOUTS.has(layout)
      ? ASK_OFF.ownQuestion
      : session.liveView === null || !session.live
        ? ASK_OFF.notLive
        : quick !== null
          ? ASK_OFF.showing
          : null;

  const failed = (failure: unknown) => {
    const message = quickPollFailed(failure);
    const moved = message === QUICK_POLL_REFUSAL_MESSAGES.slide_moved;
    // Heard after the move, it shows on the new slide and goes with the next move like any other.
    setError({ message, aboutTheMove: moved && latestSlide.current === slide });
  };
  const began = () => setStarted((count) => count + 1);
  const once = async <T>(call: () => Promise<T>, otherwise: T): Promise<T> => {
    if (sending.current) return otherwise;
    sending.current = true;
    setBusy(true);
    began();
    setError(null);
    try {
      return await call();
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };
  const act = (call: () => Promise<QuickPollView>, refused?: () => void) =>
    once(
      () =>
        send(
          slide,
          () =>
            call().then((answer) => {
              if (answer.poll === undefined)
                throw new Error('A quick word cloud or short text needs OpenResponseControlLive');
              return receivedClock(answer.poll);
            }),
          (failure) => {
            failed(failure);
            refused?.();
            return null;
          },
        ),
      false,
    );
  const onCurrent = (call: (id: string) => Promise<QuickPollView>) =>
    quick === null ? Promise.resolve(false) : act(() => call(quick.quick.id));

  const start = (poll: QuickPollStart, refused?: () => void) =>
    act(() => api.startQuickPoll(deckId, { ...poll, slide }), refused);

  return {
    deckId,
    core: { slide, once, began, clearError, failed, reread, start },
    value: {
      control: quick,
      open: null,
      hide: () => Promise.resolve(false),
      restore: () => Promise.resolve(false),
      off,
      busy,
      started,
      error: error?.message ?? (quick === null ? null : readError),
      clearError,
      start: (poll) => start(poll),
      close: () => onCurrent((id) => api.closeQuickPoll(deckId, id)),
      reveal: () => onCurrent((id) => api.revealQuickPoll(deckId, id)),
      back: () => onCurrent((id) => api.dismissQuickPoll(deckId, id)),
      round: () => onCurrent((id) => api.startQuickPollRound(deckId, id)),
      size: (small) => onCurrent((id) => api.sizeQuickPoll(deckId, id, small)),
      save: (question) =>
        quick === null
          ? Promise.resolve(null)
          : once<QuickPollItem | null>(async () => {
              try {
                const item = await api.saveQuickPoll(deckId, quick.quick.id, question);
                saved(item);
                return item;
              } catch (failure) {
                failed(failure);
                reread(slide);
                return null;
              }
            }, null),
    },
  };
}

// The value OpenResponseControlLive gives under PollControlLive: the poll's, with a quick word cloud or short text as
// the current one when the presenter's slide has one. Null outside a PollControlLive.
export function useQuickOpenSource(
  outer: QuickPollSource | null,
  side: OpenResponseQuickSide,
): QuickPollSource | null {
  if (outer === null) return null;
  const { deckId, core, value } = outer;
  const { slide } = core;
  const open = side.control;

  // One call of an open one: its answer is taken in, and a failure says why and reads the slide again.
  const run = async <T>(call: () => Promise<T>, take: (answer: T) => void) => {
    try {
      take(await call());
      return true;
    } catch (failure) {
      core.failed(failure);
      side.reread(slide);
      return false;
    }
  };
  const taken = (view: QuickPollView['open']) => {
    if (view === undefined) throw new Error('The answer is not a word cloud or short text');
    side.arrive(slide, receivedClock(view));
  };
  const act = (call: () => Promise<QuickPollView>) =>
    core.once(() => run(call, (answer) => taken(answer.open)), false);
  const onCurrent = (
    call: (id: string) => Promise<QuickPollView>,
    otherwise: () => Promise<boolean>,
  ) => (open === null ? otherwise() : act(() => call(open.quick.id)));
  const change = (number: number, action: 'hide' | 'restore') => {
    if (open === null) return Promise.resolve(false);
    core.began();
    core.clearError();
    // A word's number is its rank, which may have changed by the time the call arrives: its text says which is meant.
    const text =
      open.kind === 'word-cloud'
        ? open.entries.find((entry) => entry.number === number)?.text
        : undefined;
    return run(
      () => side.entry(slide, number, action, open.round, text),
      () => undefined,
    ).then(async (done) => {
      if (done) await side.reread(slide);
      return done;
    });
  };

  return {
    deckId,
    core,
    value: {
      ...value,
      open,
      off: value.off ?? (open === null ? null : ASK_OFF.showing),
      error: value.error ?? (open === null ? null : side.error),
      // A refused start reads both routes: the one that is open may be of the other kind, its event missed.
      start: (poll) => {
        if (!isOpenPreset(poll.preset)) return core.start(poll, () => void side.reread(slide));
        return core.once(async () => {
          const done = await run(
            () => api.startQuickPoll(deckId, { ...poll, slide }),
            (answer) => taken(answer.open),
          );
          if (!done) core.reread(slide);
          return done;
        }, false);
      },
      close: () => onCurrent((id) => api.closeQuickPoll(deckId, id), value.close),
      back: () => onCurrent((id) => api.dismissQuickPoll(deckId, id), value.back),
      round: () => onCurrent((id) => api.startQuickPollRound(deckId, id), value.round),
      size: (small) =>
        onCurrent(
          (id) => api.sizeQuickPoll(deckId, id, small),
          () => value.size(small),
        ),
      save: (question) =>
        open === null
          ? value.save(question)
          : core.once<QuickPollItem | null>(async () => {
              let item: QuickPollItem | null = null;
              await run(
                () => api.saveQuickPoll(deckId, open.quick.id, question),
                (answer) => {
                  item = answer;
                  side.saved(answer.id, answer.saved);
                },
              );
              return item;
            }, null),
      hide: (number) => change(number, 'hide'),
      restore: (number) => change(number, 'restore'),
    },
  };
}

// The current quick word cloud or short text, for what draws beside the providers (the Now preview, the window's
// layout). Null outside them too.
export function useQuickOpen(): QuickOpenControlView | null {
  return useContext(QuickPollContext)?.value.open ?? null;
}
