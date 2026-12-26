import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { ApiError, api } from '../api/client';
import { languagePath, useGuestLanguageCode } from '../guest/language/GuestLanguageContext';
import type { AudienceOpenResponses, AudienceStatus } from '../guest/useAudience';
import { receivedClock } from '../time/received';
import type { RoundClock } from '../time/types';
import { OPEN_RESPONSE_REREAD } from './errors';
import type {
  GuestResponseView,
  OpenTextEvent,
  StoredText,
  StoredWords,
  TextRequest,
  WordCloudEvent,
  WordsRequest,
} from './types';

// The audience connection's word-cloud and open-text events, provided by GuestLive. Null outside a guest page: a card
// there shows only what its GET returns.
export const AudienceOpenResponsesContext = createContext<AudienceOpenResponses | null>(null);

export type RoomEvent = WordCloudEvent | OpenTextEvent;

export type OpenResponse = {
  // The guest's view from GET /api/join/{code}/slides/{slide}/response, with their stored entry after each accepted send.
  // Null until the first read answers, and while a read has failed.
  view: GuestResponseView | null;
  // The newest audience event for this slide, when one has arrived since the card mounted.
  room: RoomEvent | null;
  // The last failed call's code (the card words it with openResponseErrorSentence), or null. The code is undefined for
  // a network failure.
  error: { code: string | undefined } | null;
  sending: boolean;
  // An answer for the round on screen reached the server after its time ran out (too_late), so it doesn't count. It
  // lasts until the next round, or the same one opening again.
  late: boolean;
  // The round on screen is closed and had a time limit while this card showed it.
  timedOut: boolean;
  // PUT .../words or .../answer for the round the view holds. Resolves true once the server stored the entry.
  sendWords(words: string[]): Promise<boolean>;
  sendText(text: string): Promise<boolean>;
};

type Held<T> = { key: string; value: T };

function failureOf(error: unknown): { code: string | undefined } {
  return { code: error instanceof ApiError ? error.code : undefined };
}

type RoundFields = { phase: GuestResponseView['phase']; number: number; revision: number };

// Whether next is the same round as held or a later one: a higher number, or the same number at a higher revision, or at
// the same revision unless a draft would replace an open or closed round.
export function newerRound(next: RoundFields, held: RoundFields): boolean {
  if (next.number !== held.number) return next.number > held.number;
  if (next.revision !== held.revision) return next.revision > held.revision;
  return next.phase !== 'draft' || held.phase === 'draft';
}

const REREAD_RETRY_MS = 2000;

// Whether the round is open again since an answer came too late for it, so it can be answered.
function reopened({ phase, clock }: GuestResponseView, lateFor: number | undefined): boolean {
  if (phase !== 'open') return false;
  return clock === undefined || lateFor === undefined || clock.closesAt > lateFor;
}

// Whether the stored entry is what was typed. The server trims, and may keep another casing of a word.
export const holdsText = (stored: string, typed: string) => stored === typed.trim();
export function holdsWords(stored: readonly string[], typed: readonly string[]): boolean {
  const kept = new Set(stored.map((word) => word.toLowerCase()));
  return typed.every((word) => word.trim() === '' || kept.has(word.trim().toLowerCase()));
}

const KIND_OF_EVENT = { wordCloud: 'word-cloud', openText: 'open-text' } as const;

// The view with the round fields of a newer event of its kind. A new round starts with no stored entry.
function advance(view: GuestResponseView, event: RoomEvent): GuestResponseView {
  if (KIND_OF_EVENT[event.type] !== view.kind || !newerRound(event, view)) return view;
  const fresh = event.number > view.number;
  const round =
    event.phase === 'draft' ? { phase: event.phase } : { phase: event.phase, round: event.round };
  const fields = {
    ...round,
    question: view.question,
    number: event.number,
    revision: event.revision,
    revealed: event.revealed,
    guests: event.guests,
    ...(event.clock ? { clock: event.clock } : {}),
  };
  return view.kind === 'word-cloud'
    ? { ...fields, kind: view.kind, mineWords: fresh ? [] : view.mineWords }
    : { ...fields, kind: view.kind, mineText: fresh ? '' : view.mineText };
}

// The phone's one hook for a word-cloud or open-text slide (SW-8 D9, D13). While status is live it subscribes to the
// slide's audience events, then GETs the guest's view, again after each reconnect, so no event falls between the read
// and the subscription and nothing missed while offline shows. Each newer event moves the view to its round. A stale or
// wrong_phase refusal reads the view again and keeps its sentence. One send, with its reread, is in flight at a time on a slide and connection.
export function useOpenResponse(code: string, slide: number, status: AudienceStatus): OpenResponse {
  const audience = useContext(AudienceOpenResponsesContext);
  const key = `${code}:${slide}`;
  // The language the phone reads in (SW-883): the view is read again in it when it changes.
  const language = useGuestLanguageCode();
  const base = `${languagePath(language)}/api/join/${encodeURIComponent(code)}/slides/${slide}`;
  const [view, setView] = useState<Held<GuestResponseView> | null>(null);
  const [room, setRoom] = useState<Held<RoomEvent> | null>(null);
  const [error, setError] = useState<Held<{ code: string | undefined } | null> | null>(null);
  const [sending, setSending] = useState(false);
  // The last round an answer came too late for, with that opening's closesAt, and the last round seen with a clock.
  const [lateRound, setLateRound] = useState<Held<{ number: number; closesAt?: number }> | null>(
    null,
  );
  const [timedRound, setTimedRound] = useState<Held<number> | null>(null);
  // Moves on each effect cleanup and each send, so a send's late answer never lands on a later slide, connection or send.
  const generation = useRef(0);
  const live = status === 'live';

  // A read never takes the view back to an older round than one an event already brought.
  const accept = useCallback(
    (value: GuestResponseView) =>
      setView((held) =>
        held?.key === key && !newerRound(value, held.value) ? held : { key, value },
      ),
    [key],
  );

  useEffect(() => {
    // Each slide and connection starts a generation; a send from an earlier one no longer holds the card.
    const leave = () => {
      generation.current += 1;
      setSending(false);
    };
    if (!live) return leave;
    let gone = false;
    // The newest event so far, laid over the read when it answers: before the first read there is no view to advance.
    let pending: RoomEvent | null = null;
    const take = (event: RoomEvent) => {
      if (gone || event.slide !== slide) return;
      if (pending === null || newerRound(event, pending)) pending = event;
      setRoom((held) =>
        held?.key === key && !newerRound(event, held.value) ? held : { key, value: event },
      );
      setView((held) => (held?.key === key ? { key, value: advance(held.value, event) } : held));
    };
    const stopWords = audience?.onWordCloud(take);
    const stopText = audience?.onOpenText(take);
    api.get<GuestResponseView>(`${base}/response`).then(
      (reply) => {
        const value = receivedClock(reply);
        if (gone) return;
        accept(pending ? advance(value, pending) : value);
        setError({ key, value: null });
      },
      (failure: unknown) => {
        if (gone) return;
        setView(null);
        setError({ key, value: failureOf(failure) });
      },
    );
    return () => {
      gone = true;
      leave();
      stopWords?.();
      stopText?.();
    };
  }, [live, audience, base, key, slide, accept, language]);

  const current = view?.key === key ? view.value : null;
  if (current?.clock) {
    if (timedRound?.key !== key || timedRound.value !== current.number)
      setTimedRound({ key, value: current.number });
  } else if (current?.phase === 'open' && timedRound !== null) setTimedRound(null);

  // performance.now(), which the countdown is counted by, can stop while a phone sleeps, so a card that shows again with
  // a clock running reads its view once more (C1). A failed read leaves the view as it is and is tried again.
  const timed = current?.clock !== undefined;
  useEffect(() => {
    if (!live || !timed) return;
    let gone = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Each time the page shows starts its own chain of tries, and ends the one before.
    let shows = 0;
    const refresh = () => {
      clearTimeout(timer);
      const show = ++shows;
      if (document.visibilityState !== 'visible') return;
      const sends = generation.current;
      const again = () => {
        if (!gone && show === shows) timer = setTimeout(refresh, REREAD_RETRY_MS);
      };
      api.get<GuestResponseView>(`${base}/response`).then((reply) => {
        const value = receivedClock(reply);
        // A send since this read went out may have stored an entry the reply doesn't have.
        if (generation.current !== sends) again();
        else if (!gone) accept(value);
      }, again);
    };
    document.addEventListener('visibilitychange', refresh);
    return () => {
      gone = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [live, timed, base, accept]);

  // store merges the stored entry into the newest view held, and only while that view is still the round that was sent.
  const send = useCallback(
    async <T>(
      path: string,
      { round, number, clock }: { round: string; number: number; clock?: RoundClock },
      body: unknown,
      // Whether a view already holds what this send carries: a reply that was lost stored it.
      holds: (read: GuestResponseView) => boolean,
      store: (held: GuestResponseView, value: T) => GuestResponseView,
    ) => {
      const mine = ++generation.current;
      const ours = () => generation.current === mine;
      setSending(true);
      try {
        const value = await api.put<T>(`${base}/${path}`, body);
        if (!ours()) return false;
        setView((held) =>
          held?.key === key && held.value.round === round
            ? { key, value: store(held.value, value) }
            : held,
        );
        setError({ key, value: null });
        return true;
      } catch (failure) {
        if (!ours()) return false;
        // The card says a late answer in its own words, unless the server turns out to hold it already.
        const late = failure instanceof ApiError && failure.code === 'too_late';
        const sayLate = (closesAt = clock?.closesAt) =>
          setLateRound({ key, value: { number, closesAt } });
        setError({ key, value: late ? null : failureOf(failure) });
        if (failure instanceof ApiError && OPEN_RESPONSE_REREAD.includes(failure.code ?? '')) {
          try {
            const reread = receivedClock(await api.get<GuestResponseView>(`${base}/response`));
            if (!ours()) return false;
            accept(reread);
            if (late) {
              if (reread.number === number && holds(reread)) return true;
              sayLate(reread.clock?.closesAt);
            }
          } catch (reread) {
            if (!ours()) return false;
            if (late) sayLate();
            setError({ key, value: failureOf(reread) });
          }
        }
        return false;
      } finally {
        if (ours()) setSending(false);
      }
    },
    [base, key, accept, language],
  );

  const sendWords = useCallback(
    (words: string[]) => {
      if (current?.kind !== 'word-cloud' || current.phase !== 'open' || sending)
        return Promise.resolve(false);
      const body: WordsRequest = { round: current.round, revision: current.revision, words };
      return send<StoredWords>(
        'words',
        current,
        body,
        (read) => read.kind === 'word-cloud' && holdsWords(read.mineWords, words),
        (held, stored) =>
          held.kind === 'word-cloud' ? { ...held, mineWords: stored.words } : held,
      );
    },
    [current, send, sending],
  );

  const sendText = useCallback(
    (text: string) => {
      if (current?.kind !== 'open-text' || current.phase !== 'open' || sending)
        return Promise.resolve(false);
      const body: TextRequest = { round: current.round, revision: current.revision, text };
      return send<StoredText>(
        'answer',
        current,
        body,
        (read) => read.kind === 'open-text' && holdsText(read.mineText, text),
        (held, stored) => (held.kind === 'open-text' ? { ...held, mineText: stored.text } : held),
      );
    },
    [current, send, sending],
  );

  return {
    view: current,
    room: room?.key === key ? room.value : null,
    error: error?.key === key ? error.value : null,
    sending,
    late:
      lateRound?.key === key &&
      lateRound.value.number === current?.number &&
      !reopened(current, lateRound.value.closesAt),
    timedOut:
      current?.phase === 'closed' && timedRound?.key === key && timedRound.value === current.number,
    sendWords,
    sendText,
  };
}
