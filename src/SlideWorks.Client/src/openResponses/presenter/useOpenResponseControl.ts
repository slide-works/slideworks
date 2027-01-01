import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { ApiError, api } from '../../api/client';
import { AUDIENCE_EVENT_METHOD, isAudienceEvent } from '../../guest/audienceEvents';
import { useDeckConnection } from '../../realtime/useDeckConnection';
import { receivedClock } from '../../time/received';
import { englishT } from '@slideworks/core/i18n';
import { openResponseErrorSentence } from '../errors';
import { newerRound } from '../useOpenResponse';
import { ENTRY_GONE, QUICK_POLL_REFUSAL_MESSAGES } from '../../quickPolls/messages';
import type { QuickControl, QuickSaved } from '../../quickPolls/types';
import type { EntryChangeRequest, OpenResponseControlView } from '../types';

// What the presenter panel and the phone strip read. There is no reveal: results stay live (D14).
export type OpenResponseControlValue = {
  control: OpenResponseControlView | null;
  open(): Promise<void>;
  close(): Promise<void>;
  newRound(): Promise<void>;
  // 10 seconds more on an open round with a time limit.
  addTime(): Promise<void>;
  hide(number: number): Promise<void>;
  restore(number: number): Promise<void>;
  error: string | null;
  // What the error came from: a read or the live watch (what is shown may be out of date), or an action the presenter
  // took. null with no error.
  errorFrom: SlideError['from'] | 'watch' | null;
};

type SlideError = { slide: number; message: string; from: 'read' | 'action' };

type Views = ReadonlyMap<number, OpenResponseControlView | null>;

type Source = { deckId: string; value: OpenResponseControlValue };

// The presenter's view of a quick word cloud or short text (SW-619 C11).
export type QuickOpenControlView = OpenResponseControlView & { quick: QuickControl };

// What quick polls need of this hook: the view held for the presenter's slide when it is a quick one, which the slide's
// own panel and strip never see, and how an answered view of theirs is taken in.
export type OpenResponseQuickSide = {
  control: QuickOpenControlView | null;
  // The message for a failed read or a watch that isn't arriving.
  error: string | null;
  // Takes a view an action answered. A dismissed one removes the view held with its id, and no later view of it is taken.
  arrive(slide: number, view: OpenResponseControlView): void;
  reread(slide: number): Promise<unknown>;
  // POST .../response/entries/{number}/hide or /restore for this round. The slide is read again rather than the answer
  // taken: it may be older than a change of size, which raises no revision.
  entry(
    slide: number,
    number: number,
    action: 'hide' | 'restore',
    round: string | undefined,
    // A word cloud's word as shown.
    text: string | undefined,
  ): Promise<unknown>;
  // Save answers with the list's item, not a view: the held view's `saved` follows it.
  saved(id: string, saved: QuickSaved): void;
};

// The held views without the quick ones `drop` picks: their slides are read again.
const withoutQuick = (held: Views, drop: (quick: QuickControl) => boolean): Views => {
  const kept = [...held].filter(([, view]) => !view?.quick || !drop(view.quick));
  return kept.length === held.size ? held : new Map(kept);
};

export const OpenResponseControlContext = createContext<Source | null>(null);

// A slide that has not been read yet is missing. null means the route said this slide is not a word cloud or open text.
const WATCH_RETRY_DELAYS_MS: readonly number[] = [2000, 5000, 15000];

const ADD_TIME_REFUSED = "Couldn't add 10 seconds. The time was up or the question had closed.";

const WATCH_FAILED = "Live updates aren't arriving. The entries shown may be behind.";

function responsePath(deckId: string, slide: number): string {
  return `/api/decks/${encodeURIComponent(deckId)}/slides/${slide}/response`;
}

function sentenceFor(failure: unknown): string {
  return openResponseErrorSentence(
    failure instanceof ApiError ? failure.code : undefined,
    englishT,
  );
}

// What a refused hide or restore says where the general sentence would be wrong: a 409 is for a round that is no longer
// the current one, as another screen has moved it on, and no_entry for an entry that has gone.
function entryRefused(failure: unknown): string | null {
  if (!(failure instanceof ApiError)) return null;
  if (failure.status === 409) return QUICK_POLL_REFUSAL_MESSAGES.wrong_phase;
  return failure.code === 'no_entry' ? ENTRY_GONE : null;
}

// The presenter's open-response controls for one deck. From the moment it is used it watches the deck's audience
// (WatchAudience, again after every reconnect) and reads GET /api/decks/{id}/slides/{slide}/response. It is not
// useOpenResponse. A 404 means the slide is not a word cloud or open text. Any other failed read keeps the view already
// held and shows the sentence for the error code. Open, close, new round, hide and restore POST their routes and never
// reject.
//
// A quick word cloud's or short text's view is held too, but `control` is null for it: it is useQuickPoll's (SW-619).
export function useOpenResponseControl(deckId: string, slide: number): OpenResponseControlValue {
  return useOpenResponseSource(deckId, slide).value;
}

export function useOpenResponseSource(
  deckId: string,
  slide: number,
): { value: OpenResponseControlValue; quick: OpenResponseQuickSide } {
  const connection = useDeckConnection();
  const [views, setViews] = useState<Views>(new Map());
  const [error, setError] = useState<SlideError | null>(null);
  const [reads, setReads] = useState(0);
  const [watchFailed, setWatchFailed] = useState(false);
  const watchTried = useRef(false);
  const failedWatch = useRef(false);
  const retryWatch = useRef<() => void>(() => undefined);
  const tick = useRef(0);
  // The quick polls dismissed while this window has followed the deck.
  const dismissed = useRef(new Set<string>());
  const arrivals = useRef(new Map<number, number>());
  // Reads are numbered as they are sent, with the number of the last one answered for each slide.
  const readsSent = useRef(0);
  const answered = useRef(new Map<number, number>());
  const latestSlide = useRef(slide);
  useEffect(() => {
    latestSlide.current = slide;
  }, [slide]);

  const [shownDeck, setShownDeck] = useState(deckId);
  if (shownDeck !== deckId) {
    setShownDeck(deckId);
    setViews(new Map());
    setError(null);
    setReads(0);
    setWatchFailed(false);
  }
  const [shownSlide, setShownSlide] = useState(slide);
  if (shownSlide !== slide) {
    setShownSlide(slide);
    setError(null);
  }

  // Replies can answer in any order. Views of the same round are ordered by what they say. A view of another round is
  // not taken when it is overtaken: an event or an action brought a view after its read was sent.
  const dismiss = useCallback((id: string) => {
    dismissed.current.add(id);
    setViews((held) => withoutQuick(held, (quick) => quick.id === id));
  }, []);

  const take = useCallback(
    (at: number, view: OpenResponseControlView, overtaken = false) => {
      // Dismissal is for good, by id, however late a view of it lands (C3).
      if (view.quick?.dismissed) return dismiss(view.quick.id);
      if (view.quick && dismissed.current.has(view.quick.id)) return;
      setViews((held) => {
        const shown = held.get(at);
        // A quick one's views are ordered across its rounds too: an action's late answer never brings an earlier round back.
        const ordered =
          !!shown &&
          ((view.quick !== undefined && shown.quick?.id === view.quick.id) ||
            (!!shown.round && shown.round === view.round));
        const drop = ordered ? !newerRound(view, shown) : overtaken;
        return drop ? held : new Map(held).set(at, view);
      });
    },
    [dismiss],
  );

  const arrive = useCallback(
    (at: number, view: OpenResponseControlView) => {
      // A dismissal says nothing of what its slide holds now, so a read on its way still counts.
      if (!view.quick?.dismissed) arrivals.current.set(at, ++tick.current);
      take(at, view);
    },
    [take],
  );

  const markAbsent = useCallback((at: number) => {
    setViews((held) => (held.get(at) === null ? held : new Map(held).set(at, null)));
  }, []);

  useEffect(() => {
    watchTried.current = false;
    failedWatch.current = false;
    arrivals.current = new Map();
    answered.current = new Map();
    dismissed.current = new Set();
    const stopEvents = connection.on(AUDIENCE_EVENT_METHOD, (event: unknown) => {
      if (!isAudienceEvent(event)) return;
      if (event.type !== 'wordCloud' && event.type !== 'openText') return;
      if (event.quick?.dismissed) dismiss(event.quick.id);
      if (!watchTried.current) return;
      if (event.slide !== latestSlide.current) return;
      setReads((count) => count + 1);
    });
    let gone = false;
    let retries = 0;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    const watch = () => {
      clearTimeout(retryTimer);
      connection.invoke('WatchAudience', deckId).then(
        () => {
          if (gone) return;
          retries = 0;
          failedWatch.current = false;
          setWatchFailed(false);
          watchTried.current = true;
          setReads((count) => count + 1);
        },
        () => {
          if (gone) return;
          failedWatch.current = true;
          setWatchFailed(true);
          watchTried.current = true;
          setReads((count) => count + 1);
          if (retries < WATCH_RETRY_DELAYS_MS.length)
            retryTimer = setTimeout(watch, WATCH_RETRY_DELAYS_MS[retries++]);
        },
      );
    };
    retryWatch.current = () => {
      if (failedWatch.current) watch();
    };
    const stopUp = connection.onUp(() => {
      // A quick poll may have been dismissed while the connection was down.
      setViews((held) => withoutQuick(held, () => true));
      retries = 0;
      watch();
    });
    return () => {
      gone = true;
      clearTimeout(retryTimer);
      retryWatch.current = () => undefined;
      stopEvents();
      stopUp();
    };
  }, [connection, deckId, dismiss]);

  const watchedSlide = useRef(slide);
  useEffect(() => {
    if (watchedSlide.current === slide) return;
    watchedSlide.current = slide;
    retryWatch.current();
  }, [slide]);

  const read = useCallback(
    // Resolves false when the read failed.
    (at: number, isGone: () => boolean): Promise<boolean> => {
      const sentAt = tick.current;
      const number = ++readsSent.current;
      const overtaken = () => (arrivals.current.get(at) ?? 0) > sentAt;
      // A later read has already answered, or nothing waits for this one.
      const stale = () => isGone() || (answered.current.get(at) ?? 0) > number;
      return api.get<OpenResponseControlView>(responsePath(deckId, at)).then(
        (reply) => {
          const view = receivedClock(reply);
          if (stale()) return true;
          answered.current.set(at, number);
          take(at, view, overtaken());
          setError((shown) => (shown?.slide === at && shown.from === 'read' ? null : shown));
          return true;
        },
        (failure: unknown) => {
          if (stale() || overtaken()) return true;
          if (failure instanceof ApiError && failure.status === 404) {
            answered.current.set(at, number);
            markAbsent(at);
            return true;
          }
          setError((shown) =>
            shown?.slide === at && shown.from !== 'read'
              ? shown
              : { slide: at, message: sentenceFor(failure), from: 'read' },
          );
          return false;
        },
      );
    },
    [deckId, markAbsent, take],
  );

  useEffect(() => {
    if (reads === 0) return;
    let gone = false;
    void read(slide, () => gone);
    return () => {
      gone = true;
    };
  }, [reads, slide, read]);

  const post = useCallback(
    (suffix: string, body?: { seconds: 10 } | EntryChangeRequest) => async () => {
      const at = latestSlide.current;
      setError(null);
      try {
        const path = `${responsePath(deckId, at)}${suffix}`;
        arrive(at, receivedClock(await api.post<OpenResponseControlView>(path, body)));
      } catch (failure) {
        // Refused once the round has closed or its time is up, which the server can know before this window does.
        const late = suffix === '/time' && failure instanceof ApiError && failure.status === 409;
        const message = late
          ? ADD_TIME_REFUSED
          : ((suffix.startsWith('/entries/') ? entryRefused(failure) : null) ??
            sentenceFor(failure));
        setError({ slide: at, message, from: 'action' });
        await read(at, () => latestSlide.current !== at);
      }
    },
    [deckId, arrive, read],
  );

  const held = views.get(slide) ?? null;
  const quick = held?.quick ? (held as QuickOpenControlView) : null;
  const control = quick === null ? held : null;

  // performance.now() can stop while a phone remote sleeps, so a page that shows again with a clock running reads once
  // more (C1). A failed read is tried again, as a watch is.
  const clockRuns = held?.clock !== undefined;
  useEffect(() => {
    if (!clockRuns) return;
    let gone = false;
    let retries = 0;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    // Each time the page shows starts its own chain of tries, and ends the one before.
    let shows = 0;
    const refresh = () => {
      clearTimeout(retryTimer);
      const show = ++shows;
      if (document.visibilityState !== 'visible') return;
      void read(slide, () => gone).then((answered) => {
        if (show !== shows) return;
        if (answered) retries = 0;
        else if (!gone && retries < WATCH_RETRY_DELAYS_MS.length)
          retryTimer = setTimeout(refresh, WATCH_RETRY_DELAYS_MS[retries++]);
      });
    };
    // Each show has its own three tries.
    const shown = () => {
      retries = 0;
      refresh();
    };
    document.addEventListener('visibilitychange', shown);
    return () => {
      gone = true;
      clearTimeout(retryTimer);
      document.removeEventListener('visibilitychange', shown);
    };
  }, [clockRuns, slide, read]);
  const message =
    error?.slide === slide ? error.message : watchFailed && held !== null ? WATCH_FAILED : null;
  const messageFrom = error?.slide === slide ? error.from : message === null ? null : 'watch';

  const reread = useCallback((at: number) => read(at, () => latestSlide.current !== at), [read]);
  const entry = useCallback<OpenResponseQuickSide['entry']>(
    (at, number, action, round, text) =>
      api.post(`${responsePath(deckId, at)}/entries/${number}/${action}`, {
        round,
        text,
      }),
    [deckId],
  );
  const saved = useCallback((id: string, to: QuickSaved) => {
    setViews((views) => {
      const next = new Map(views);
      for (const [at, view] of views)
        if (view?.quick?.id === id) next.set(at, { ...view, quick: { ...view.quick, saved: to } });
      return next;
    });
  }, []);
  const side = useMemo<OpenResponseQuickSide>(
    () => ({ control: quick, error: message, arrive, reread, entry, saved }),
    [quick, message, arrive, reread, entry, saved],
  );

  // A quick one's failure is useQuickPoll's to say: the slide's own panel and strip draw on any error.
  const ownError = quick === null ? message : null;
  const ownErrorFrom = quick === null ? messageFrom : null;
  const value = useMemo<OpenResponseControlValue>(() => {
    // Says which round is shown and, for a word cloud, which word: a word's number is its rank, which may have changed
    // by the time the call arrives.
    const change = (number: number, action: 'hide' | 'restore') =>
      post(`/entries/${number}/${action}`, {
        round: control?.round,
        text:
          control?.kind === 'word-cloud'
            ? control.entries.find((entry) => entry.number === number)?.text
            : undefined,
      })();
    return {
      control,
      open: () => post('/open')(),
      close: () => post('/close')(),
      newRound: () => post('/new-round')(),
      addTime: () => post('/time', { seconds: 10 })(),
      hide: (number) => change(number, 'hide'),
      restore: (number) => change(number, 'restore'),
      error: ownError,
      errorFrom: ownErrorFrom,
    };
  }, [control, ownError, ownErrorFrom, post]);
  return { value, quick: side };
}

// The panel and the strip read the provider for deckId. Anywhere else is a wiring mistake.
export function useOpenResponsePanel(deckId: string): OpenResponseControlValue {
  const source = useContext(OpenResponseControlContext);
  if (source === null)
    throw new Error('useOpenResponsePanel needs an open-response control provider');
  if (source.deckId !== deckId)
    throw new Error(
      `useOpenResponsePanel(${deckId}) is under the provider for deck ${source.deckId}`,
    );
  return source.value;
}
