import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { ApiError, api } from '../api/client';
import { AUDIENCE_EVENT_METHOD, isAudienceEvent } from '../guest/audienceEvents';
import { useLiveSessionContext } from '../live/LiveSessionProvider';
import { useDeckConnection } from '../realtime/useDeckConnection';
import { useJoin } from '../slides/JoinContext';
import {
  PollScreenProvider,
  usePollScreenSource,
  type PollScreenSource,
} from '../slides/PollContext';
import { RETRY_DELAYS_MS, usePresenterSlide } from '../slides/PollScreenLive';
import { useSlideNumber } from '../slides/slideNumber';
import { receivedClock } from '../time/received';
import type { OpenResponseControlView } from './types';
import { newerRound, type RoomEvent } from './useOpenResponse';

export type OpenResponseScreenLiveProps = {
  deckId: string;
  // The same flag PollScreenLive takes: the viewer may present the deck (DeckPlayView.isOwner).
  owner: boolean;
  children: ReactNode;
};

type Screen = {
  mark: (slide: number) => () => void;
  screens: ReadonlyMap<number, RoomEvent>;
};

const ScreenContext = createContext<Screen | null>(null);

// Called by the word-cloud and open-text layouts: the newest round of the slide the layout is rendered on, with hidden
// entries left out, while the nearest OpenResponseScreenLive follows it. Null outside one, outside a slide, and until the
// first read or event for the slide arrives.
export function useOpenResponseScreen(): RoomEvent | null {
  const screen = useContext(ScreenContext);
  const slide = useSlideNumber();
  const mark = screen?.mark;
  useEffect(() => {
    if (mark === undefined || slide === null) return;
    return mark(slide);
  }, [mark, slide]);
  return screen !== null && slide !== null ? (screen.screens.get(slide) ?? null) : null;
}

// The big screen never shows a hidden entry (SW-8 D4, D6). A round's entries show as soon as they arrive (D14).
function shownOf(event: RoomEvent): RoomEvent {
  return event.type === 'wordCloud'
    ? { ...event, words: event.words.filter((word) => !word.hidden) }
    : { ...event, answers: event.answers.filter((answer) => !answer.hidden) };
}

export function screenOfControl(slide: number, view: OpenResponseControlView): RoomEvent {
  const round =
    view.phase === 'draft' ? { phase: view.phase } : { phase: view.phase, round: view.round };
  const fields = {
    ...round,
    slide,
    number: view.number,
    revision: view.revision,
    revealed: view.revealed,
    guests: view.guests,
    ...(view.clock ? { clock: view.clock } : {}),
    ...(view.quick ? { quick: view.quick, question: view.question } : {}),
  };
  const shown = view.entries.filter((entry) => !entry.hidden);
  return view.kind === 'word-cloud'
    ? {
        ...fields,
        type: 'wordCloud',
        words: shown.map((entry) => ({ text: entry.text, count: entry.count!, hidden: false })),
      }
    : {
        ...fields,
        type: 'openText',
        answers: shown.map((entry) => ({ number: entry.number, text: entry.text, hidden: false })),
      };
}

// A quick word cloud or short text over the presenter's slide (SW-619 C6, C11), as the poll screen that draws its
// overlay; null for a slide's own. `event` has its hidden entries left out already.
export function quickScreenOf(event: RoomEvent): PollScreenSource {
  const { quick } = event;
  if (quick === undefined || quick.dismissed) return null;
  return {
    slide: event.slide,
    screen: {
      phase: event.phase,
      number: event.number,
      answered: event.guests,
      counts: null,
      answerShown: false,
      correct: null,
      pick: 'one',
      max: null,
      ...(event.clock ? { clock: event.clock } : {}),
      quick: {
        preset: quick.preset,
        typed: quick.typed,
        small: quick.small,
        question: event.question!,
        options: [],
        open: event,
      },
    },
  };
}

const withoutQuick = (
  held: ReadonlyMap<number, RoomEvent>,
  drop: (id: string) => boolean,
): ReadonlyMap<number, RoomEvent> => {
  const kept = [...held].filter(([, event]) => !event.quick || !drop(event.quick.id));
  return kept.length === held.size ? held : new Map(kept);
};

// The word-cloud and open-text slides' live screen in the player and the audience window (SW-8 D6), inside JoinProvider.
// For a person who can present the deck, while the live session confirms them and the deck is live, it watches the deck's
// audience (WatchAudience, again after every reconnect), reads GET /api/decks/{id}/slides/{slide}/response for each slide
// a layout marked after each watch and when a slide is marked, and follows wordCloud and openText. Each slide keeps its
// newest round. Anyone else, and a page outside a JoinProvider, get null.
//
// A quick word cloud or short text lies over whatever slide the presenter is on (SW-619), so it also reads that slide
// after each watch, a plain slide too, and gives a quick one to the poll screen, over the poll screen above it. A
// dismissed one is dropped by id, however late a copy of it lands (C3).
export function OpenResponseScreenLive({ deckId, owner, children }: OpenResponseScreenLiveProps) {
  const inJoin = useJoin() !== null;
  const listening = owner && deckId !== '' && inJoin;
  const session = useLiveSessionContext();
  const active = listening && session.liveView !== null && session.live;
  const connection = useDeckConnection();
  const presenterSlide = usePresenterSlide(deckId, listening);
  // The quick polls dismissed while this page has followed the deck, and the watch whose read of the presenter's slide
  // has been answered.
  const dismissed = useRef(new Set<string>());
  const readForWatch = useRef(0);
  const [screens, setScreens] = useState<ReadonlyMap<number, RoomEvent>>(new Map());
  // How many times WatchAudience has succeeded on this connection: each success reads the marked slides again, since
  // events sent while offline are lost.
  const [watched, setWatched] = useState(0);
  const [marked, setMarked] = useState<ReadonlyMap<number, number>>(new Map());

  const apply = useCallback((event: RoomEvent) => {
    const id = event.quick?.id;
    if (id !== undefined) {
      if (event.quick!.dismissed) {
        dismissed.current.add(id);
        setScreens((held) => withoutQuick(held, (other) => other === id));
        return;
      }
      if (dismissed.current.has(id)) return;
    }
    const shown = shownOf(event);
    setScreens((held) => {
      // Rounds order the copies of one thing only: another quick poll's round 1 takes the place of a round 2.
      const current = held.get(shown.slide);
      return current && current.quick?.id === id && !newerRound(shown, current)
        ? held
        : new Map(held).set(shown.slide, shown);
    });
  }, []);

  // A new deck or a live session starting or ending starts from nothing, and no read comes before the next watch.
  const scope = `${deckId}:${active}`;
  const [shownScope, setShownScope] = useState(scope);
  if (shownScope !== scope) {
    setShownScope(scope);
    setScreens(new Map());
    setWatched(0);
  }

  useEffect(() => {
    if (!active) return;
    dismissed.current = new Set();
    readForWatch.current = 0;
    const stopEvents = connection.on(AUDIENCE_EVENT_METHOD, (event: unknown) => {
      if (isAudienceEvent(event) && (event.type === 'wordCloud' || event.type === 'openText'))
        apply(receivedClock(event));
    });
    let gone = false;
    // A refusal means this viewer can't present the deck: nothing is read and the slide shows no entries.
    const stopUp = connection.onUp(() => {
      // A quick poll may have been dismissed while the connection was down.
      setScreens((held) => withoutQuick(held, () => true));
      connection.invoke('WatchAudience', deckId).then(
        () => {
          if (!gone) setWatched((count) => count + 1);
        },
        () => undefined,
      );
    });
    return () => {
      gone = true;
      stopEvents();
      stopUp();
    };
  }, [active, connection, deckId, apply]);

  // The marked slides as a stable key, so marking a slide again does not read every slide again.
  const slides = [...marked.keys()].sort((x, y) => x - y).join(',');
  useEffect(() => {
    if (!active || watched === 0) return;
    let gone = false;
    // A failed read leaves the slide as it was; the next watch or event brings it up to date. The big screen shows the
    // room no error.
    for (const slide of slides === '' ? [] : slides.split(',').map(Number)) {
      api
        .get<OpenResponseControlView>(
          `/api/decks/${encodeURIComponent(deckId)}/slides/${slide}/response`,
        )
        .then(
          (view) => {
            if (!gone) apply(screenOfControl(slide, receivedClock(view)));
          },
          () => undefined,
        );
    }
    return () => {
      gone = true;
    };
  }, [active, deckId, slides, watched, apply]);

  // The presenter's slide, once for each watch: a marked one is read above.
  const isMarked = presenterSlide !== null && marked.has(presenterSlide);
  useEffect(() => {
    if (!active || watched === 0 || presenterSlide === null) return;
    if (readForWatch.current === watched) return;
    if (isMarked) {
      readForWatch.current = watched;
      return;
    }
    let gone = false;
    let retries = 0;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    const read = () => {
      api
        .get<OpenResponseControlView>(
          `/api/decks/${encodeURIComponent(deckId)}/slides/${presenterSlide}/response`,
        )
        .then(
          (view) => {
            if (gone) return;
            readForWatch.current = watched;
            apply(screenOfControl(presenterSlide, receivedClock(view)));
          },
          (failure: unknown) => {
            if (gone) return;
            // A 404 says the slide has nothing to read.
            if (failure instanceof ApiError && failure.status === 404) {
              readForWatch.current = watched;
              return;
            }
            if (retries < RETRY_DELAYS_MS.length)
              retryTimer = setTimeout(read, RETRY_DELAYS_MS[retries++]);
          },
        );
    };
    read();
    return () => {
      gone = true;
      clearTimeout(retryTimer);
    };
  }, [active, deckId, presenterSlide, isMarked, watched, apply]);

  const mark = useCallback((slide: number) => {
    setMarked((held) => new Map(held).set(slide, (held.get(slide) ?? 0) + 1));
    return () =>
      setMarked((held) => {
        const next = new Map(held);
        const count = (next.get(slide) ?? 0) - 1;
        if (count > 0) next.set(slide, count);
        else next.delete(slide);
        return next;
      });
  }, []);

  const value = useMemo<Screen | null>(
    () => (listening ? { mark, screens: active ? screens : new Map() } : null),
    [listening, mark, active, screens],
  );

  const outer = usePollScreenSource();
  const current = active && presenterSlide !== null ? (screens.get(presenterSlide) ?? null) : null;
  const quick = useMemo(() => (current === null ? null : quickScreenOf(current)), [current]);

  return (
    <ScreenContext value={value}>
      <PollScreenProvider source={quick ?? outer}>{children}</PollScreenProvider>
    </ScreenContext>
  );
}

const NO_MARK = () => () => undefined;

// A fixed screen for each slide, for a page that draws results it was handed and follows nothing (the print page). Each
// event is given to the layout of its slide as it is; marking a slide does nothing.
export function OpenResponseScreenStatic({
  events,
  children,
}: {
  events: readonly RoomEvent[];
  children: ReactNode;
}) {
  const value = useMemo<Screen>(
    () => ({ mark: NO_MARK, screens: new Map(events.map((event) => [event.slide, event])) }),
    [events],
  );
  return <ScreenContext value={value}>{children}</ScreenContext>;
}
