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
import type { OpenResponseControlView } from '../types';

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

// The presenter's open-response controls for one deck. From the moment it is used it watches the deck's audience
// (WatchAudience, again after every reconnect) and reads GET /api/decks/{id}/slides/{slide}/response. It is not
// useOpenResponse. A 404 means the slide is not a word cloud or open text. Any other failed read keeps the view already
// held and shows the sentence for the error code. Open, close, new round, hide and restore POST their routes and never
// reject.
export function useOpenResponseControl(deckId: string, slide: number): OpenResponseControlValue {
  const connection = useDeckConnection();
  const [views, setViews] = useState<Views>(new Map());
  const [error, setError] = useState<SlideError | null>(null);
  const [reads, setReads] = useState(0);
  const [watchFailed, setWatchFailed] = useState(false);
  const watchTried = useRef(false);
  const failedWatch = useRef(false);
  const retryWatch = useRef<() => void>(() => undefined);
  const tick = useRef(0);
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
  const take = useCallback((at: number, view: OpenResponseControlView, overtaken = false) => {
    setViews((held) => {
      const shown = held.get(at);
      const sameRound = !!shown?.round && shown.round === view.round;
      const drop = sameRound ? !newerRound(view, shown) : overtaken;
      return drop ? held : new Map(held).set(at, view);
    });
  }, []);

  const arrive = useCallback(
    (at: number, view: OpenResponseControlView) => {
      arrivals.current.set(at, ++tick.current);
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
    const stopEvents = connection.on(AUDIENCE_EVENT_METHOD, (event: unknown) => {
      if (!watchTried.current || !isAudienceEvent(event)) return;
      if (event.type !== 'wordCloud' && event.type !== 'openText') return;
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
  }, [connection, deckId]);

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
    (suffix: string, body?: { seconds: 10 }) => async () => {
      const at = latestSlide.current;
      setError(null);
      try {
        const path = `${responsePath(deckId, at)}${suffix}`;
        arrive(at, receivedClock(await api.post<OpenResponseControlView>(path, body)));
      } catch (failure) {
        // Refused once the round has closed or its time is up, which the server can know before this window does.
        const late = suffix === '/time' && failure instanceof ApiError && failure.status === 409;
        const message = late ? ADD_TIME_REFUSED : sentenceFor(failure);
        setError({ slide: at, message, from: 'action' });
        await read(at, () => latestSlide.current !== at);
      }
    },
    [deckId, arrive, read],
  );

  const control = views.get(slide) ?? null;

  // performance.now() can stop while a phone remote sleeps, so a page that shows again with a clock running reads once
  // more (C1). A failed read is tried again, as a watch is.
  const clockRuns = control?.clock !== undefined;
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
    error?.slide === slide ? error.message : watchFailed && control !== null ? WATCH_FAILED : null;
  const messageFrom = error?.slide === slide ? error.from : message === null ? null : 'watch';

  return useMemo<OpenResponseControlValue>(
    () => ({
      control,
      open: () => post('/open')(),
      close: () => post('/close')(),
      newRound: () => post('/new-round')(),
      addTime: () => post('/time', { seconds: 10 })(),
      hide: (number) => post(`/entries/${number}/hide`)(),
      restore: (number) => post(`/entries/${number}/restore`)(),
      error: message,
      errorFrom: messageFrom,
    }),
    [control, message, messageFrom, post],
  );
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
