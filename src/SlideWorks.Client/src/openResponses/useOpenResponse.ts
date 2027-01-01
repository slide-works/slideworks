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
  // The words stored before the last send of the round on screen (holdsWords).
  wordsBefore?: readonly string[];
  // An answer for the round on screen reached the server after its time ran out (too_late), so it doesn't count. It
  // lasts until the next round, or the same one opening again.
  late: boolean;
  // The round on screen is closed and had a time limit while this card showed it.
  timedOut: boolean;
  // PUT .../words or .../answer for the round the view holds. Resolves true once the server stored the entry.
  sendWords(words: string[]): Promise<boolean>;
  sendText(text: string): Promise<boolean>;
  // Reads the view again, after a read that failed.
  reread(): void;
};

type Held<T> = { key: string; value: T };

// A failed call. The code is undefined for a network failure.
type Failure = { code: string | undefined };

// A failed send stays until another send is answered, a read holds what it carried, its round goes from closed to open,
// or a later round starts. number is the round sent to; seen is the round the card showed with the failure, unset until
// the card next renders a view.
type SendFailure = Failure & {
  number: number;
  holds: (read: GuestResponseView) => boolean;
  seen?: { number: number; closed: boolean };
};

function failureOf(error: unknown): Failure {
  return { code: error instanceof ApiError ? error.code : undefined };
}

type RoundFields = {
  phase: GuestResponseView['phase'];
  number: number;
  revision: number;
  clock?: RoundClock;
};

// Whether next is the same round as held or a later one: a higher number, or the same number at a higher revision, or at
// the same revision unless a draft would replace an open or closed round. Adding time keeps the revision, so of two
// clocks of the same round and phase the one that ends later wins, then the one sent later: a message or a read that was
// overtaken never takes the time back.
export function newerRound(next: RoundFields, held: RoundFields): boolean {
  if (next.number !== held.number) return next.number > held.number;
  if (next.revision !== held.revision) return next.revision > held.revision;
  if (next.phase === held.phase && next.clock && held.clock) {
    if (next.clock.closesAt !== held.clock.closesAt)
      return next.clock.closesAt > held.clock.closesAt;
    return next.clock.now >= held.clock.now;
  }
  return next.phase !== 'draft' || held.phase === 'draft';
}

const REREAD_RETRY_MS = 2000;

// Whether a read or an event is of another round than the one the card was made for, when it was made for one.
const otherRound = (next: GuestResponseView | RoomEvent, round: string | undefined) =>
  round !== undefined && !('round' in next && next.round === round);

type LateAnswer = {
  number: number;
  closesAt?: number;
  holds: (view: GuestResponseView) => boolean;
};

// Whether the round is open again since an answer came too late for it, so it can be answered.
function reopened({ phase, clock }: GuestResponseView, lateFor: number | undefined): boolean {
  if (phase !== 'open') return false;
  return clock === undefined || lateFor === undefined || clock.closesAt > lateFor;
}

// Whether the stored entry is what was typed. The server makes each run of whitespace one space (OpenTextRules.Collapse).
const collapse = (text: string) => text.trim().replace(/\s+/g, ' ');
export const holdsText = (stored: string, typed: string) => stored === collapse(typed);

// The server's near match (OpenTextRules.GroupKeyOf): one letter added, dropped or changed, or two neighbours swapped,
// when the longer word has at least this many letters.
const NEAR_MATCH_LENGTH = 5;
function nearMatch(a: string, b: string): boolean {
  const [long, short] = a.length >= b.length ? [a, b] : [b, a];
  if (long.length < NEAR_MATCH_LENGTH || long.length - short.length > 1) return false;
  let at = 0;
  while (at < short.length && long[at] === short[at]) at++;
  if (long.length !== short.length) return long.slice(at + 1) === short.slice(at);
  const swapped = long[at] === short[at + 1] && long[at + 1] === short[at];
  return (
    long.slice(at + 1) === short.slice(at + 1) ||
    (swapped && long.slice(at + 2) === short.slice(at + 2))
  );
}

// Whether the stored words are the typed ones, both ways round. The server may keep another casing, or another guest's
// near-match spelling. Such a spelling counts only when it wasn't among the words stored before the send, so an old
// word is never taken for a change that didn't arrive.
export function holdsWords(
  stored: readonly string[],
  typed: readonly string[],
  before: readonly string[] = stored,
): boolean {
  const key = (word: string) => collapse(word).toLowerCase();
  const sent = typed.map(key).filter((word) => word !== '');
  const kept = stored.map(key);
  const old = new Set(before.map(key));
  const same = (held: string, word: string) =>
    held === word || (!old.has(held) && nearMatch(held, word));
  return (
    sent.every((word) => kept.some((held) => same(held, word))) &&
    kept.every((held) => sent.some((word) => same(held, word)))
  );
}

// The view with the stored entry a read of the same round holds.
function withEntry(view: GuestResponseView, read: GuestResponseView): GuestResponseView {
  if (view.kind === 'word-cloud' && read.kind === 'word-cloud')
    return { ...view, mineWords: read.mineWords };
  if (view.kind === 'open-text' && read.kind === 'open-text')
    return { ...view, mineText: read.mineText };
  return view;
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
// With a round (a quick poll's card), only that round's events and reads are taken: another poll on the same slide
// counts its rounds and revisions from the start again.
export function useOpenResponse(
  code: string,
  slide: number,
  status: AudienceStatus,
  round?: string,
): OpenResponse {
  const audience = useContext(AudienceOpenResponsesContext);
  const key = `${code}:${slide}`;
  // The language the phone reads in (SW-883): the view is read again in it when it changes.
  const language = useGuestLanguageCode();
  const base = `${languagePath(language)}/api/join/${encodeURIComponent(code)}/slides/${slide}`;
  const [view, setView] = useState<Held<GuestResponseView> | null>(null);
  const [room, setRoom] = useState<Held<RoomEvent> | null>(null);
  const [sendFailure, setSendFailure] = useState<Held<SendFailure | null> | null>(null);
  // Why the last read failed. It stands in for the send's failure, as there is no card to send from.
  const [readFailure, setReadFailure] = useState<Held<Failure | null> | null>(null);
  const [sending, setSending] = useState(false);
  // The last round an answer came too late for, with that opening's closesAt and whether a view holds what was sent.
  const [lateRound, setLateRound] = useState<Held<LateAnswer> | null>(null);
  // The words stored before the first send that no success has answered yet, and the round it was for.
  const [wordsBefore, setWordsBefore] = useState<Held<{
    number: number;
    words: string[];
    answered: boolean;
  }> | null>(null);
  // The last round seen with a clock.
  const [timedRound, setTimedRound] = useState<Held<number> | null>(null);
  // Moves on each effect cleanup and each send, so a send's late answer never lands on a later slide, connection or send.
  const generation = useRef(0);
  // Counts the sends, so a stored entry is kept after its generation ended, unless a later send went out.
  const sends = useRef(0);
  // Whether a send is out, for a read that goes out meanwhile.
  const underWay = useRef(false);
  const live = status === 'live';
  // Moves on to read the view again.
  const [reads, setReads] = useState(0);
  const reread = useCallback(() => setReads((count) => count + 1), []);

  // A read never takes the view back to an older round than one an event already brought.
  const accept = useCallback(
    (value: GuestResponseView) => {
      if (otherRound(value, round)) return;
      setView((held) =>
        held?.key === key && !newerRound(value, held.value) ? held : { key, value },
      );
    },
    [key, round],
  );

  // A read that holds what a failed send carried shows that only the reply was lost.
  const landed = useCallback(
    (read: GuestResponseView) => {
      if (otherRound(read, round)) return;
      setSendFailure((held) =>
        held?.key === key &&
        held.value &&
        read.number === held.value.number &&
        held.value.holds(read)
          ? { key, value: null }
          : held,
      );
    },
    [key, round],
  );

  useEffect(() => {
    // Each slide and connection starts a generation; a send from an earlier one no longer holds the card.
    const leave = () => {
      generation.current += 1;
      underWay.current = false;
      setSending(false);
    };
    if (!live) return leave;
    let gone = false;
    // The newest event so far, laid over the read when it answers: before the first read there is no view to advance.
    let pending: RoomEvent | null = null;
    const take = (event: RoomEvent) => {
      if (gone || event.slide !== slide || otherRound(event, round)) return;
      if (pending === null || newerRound(event, pending)) pending = event;
      setRoom((held) =>
        held?.key === key && !newerRound(event, held.value) ? held : { key, value: event },
      );
      setView((held) => (held?.key === key ? { key, value: advance(held.value, event) } : held));
    };
    const stopWords = audience?.onWordCloud(take);
    const stopText = audience?.onOpenText(take);
    // Another slide's failed send is over once this slide is read.
    const afterRead = (failure: Failure | null) => {
      setReadFailure({ key, value: failure });
      setSendFailure((held) => (held?.key === key ? held : null));
    };
    api.get<GuestResponseView>(`${base}/response`).then(
      (reply) => {
        const value = receivedClock(reply);
        if (gone) return;
        accept(pending ? advance(value, pending) : value);
        afterRead(null);
        landed(value);
      },
      (failure: unknown) => {
        if (gone) return;
        setView(null);
        afterRead(failureOf(failure));
      },
    );
    return () => {
      gone = true;
      leave();
      stopWords?.();
      stopText?.();
    };
  }, [live, audience, base, key, slide, round, accept, landed, language, reads]);

  const current = view?.key === key ? view.value : null;
  if (current?.clock) {
    if (timedRound?.key !== key || timedRound.value !== current.number)
      setTimedRound({ key, value: current.number });
  } else if (current?.phase === 'open' && timedRound !== null) setTimedRound(null);
  const lateHere =
    lateRound?.key === key && lateRound.value.number === current?.number ? lateRound.value : null;
  // Once the round is seen open again, the late line is over for good.
  if (lateHere && current && reopened(current, lateHere.closesAt)) setLateRound(null);
  // A revision alone says nothing: every guest's answer and every hide or restore raises it. A close and reopening that
  // the card never showed keeps the error too.
  const unsent = sendFailure?.key === key ? sendFailure.value : null;
  if (unsent && current) {
    const { seen } = unsent;
    const closed = current.phase === 'closed';
    if (seen && (current.number > seen.number || (seen.closed && current.phase === 'open')))
      setSendFailure({ key, value: null });
    else if (!seen || (closed && !seen.closed))
      setSendFailure({ key, value: { ...unsent, seen: { number: current.number, closed } } });
  }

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
      const overlaps = underWay.current;
      const again = () => {
        if (!gone && show === shows) timer = setTimeout(refresh, REREAD_RETRY_MS);
      };
      api.get<GuestResponseView>(`${base}/response`).then((reply) => {
        const value = receivedClock(reply);
        // A send out when this read went, or since, may have stored an entry the reply doesn't have.
        if (overlaps || generation.current !== sends) again();
        else if (!gone) {
          accept(value);
          landed(value);
        }
      }, again);
    };
    document.addEventListener('visibilitychange', refresh);
    return () => {
      gone = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [live, timed, base, accept, landed]);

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
      const sent = ++sends.current;
      underWay.current = true;
      setSending(true);
      // A late line from an earlier send says nothing about this one.
      setLateRound(null);
      try {
        const value = await api.put<T>(`${base}/${path}`, body);
        if (sends.current !== sent) return false;
        // The server stored it, even if the card has since reconnected or read the view in another language.
        setView((held) =>
          held?.key === key && held.value.round === round
            ? { key, value: store(held.value, value) }
            : held,
        );
        setWordsBefore((held) => held && { ...held, value: { ...held.value, answered: true } });
        // Here, not below: a reconnect during this send must not leave an earlier send's error over its stored entry.
        setSendFailure((held) => (held?.key === key ? { key, value: null } : held));
        if (!ours()) return false;
        setLateRound(null);
        return true;
      } catch (failure) {
        if (!ours()) return false;
        // The card says a late answer in its own words, unless the server turns out to hold it already.
        const late = failure instanceof ApiError && failure.code === 'too_late';
        const sayLate = (closesAt = clock?.closesAt) =>
          setLateRound({ key, value: { number, closesAt, holds } });
        const failed = (cause: unknown) => ({ key, value: { ...failureOf(cause), number, holds } });
        setSendFailure(late ? { key, value: null } : failed(failure));
        if (failure instanceof ApiError && OPEN_RESPONSE_REREAD.includes(failure.code ?? '')) {
          try {
            const read = receivedClock(await api.get<GuestResponseView>(`${base}/response`));
            if (!ours()) return false;
            accept(read);
            // The error is about what this read shows, so only a change after it ends it.
            setSendFailure((held) =>
              held?.key === key && held.value
                ? { key, value: { ...held.value, seen: undefined } }
                : held,
            );
            landed(read);
            if (late) {
              if (!otherRound(read, round) && read.number === number && holds(read)) {
                // An event can have overtaken this read, which then wasn't taken: its entry still counts.
                setView((held) =>
                  held?.key === key && held.value.round === read.round
                    ? { key, value: withEntry(held.value, read) }
                    : held,
                );
                return true;
              }
              sayLate(read.clock?.closesAt);
            }
          } catch (reread) {
            if (!ours()) return false;
            // The late line stands alone: a second message asking to try again would contradict it.
            if (late) sayLate();
            // A 404 says there is nothing here to answer any more, so trying again can't work: why the send was
            // refused stays.
            else if (!(reread instanceof ApiError && reread.status === 404))
              setSendFailure(failed(reread));
          }
        }
        return false;
      } finally {
        if (ours()) {
          underWay.current = false;
          setSending(false);
        }
      }
    },
    [base, key, round, accept, landed, language],
  );

  const sendWords = useCallback(
    (words: string[]) => {
      if (current?.kind !== 'word-cloud' || current.phase !== 'open' || sending)
        return Promise.resolve(false);
      const body: WordsRequest = { round: current.round, revision: current.revision, words };
      // A send that got no answer may have stored its words, so they don't count as stored before this one.
      const unanswered =
        wordsBefore?.key === key &&
        wordsBefore.value.number === current.number &&
        !wordsBefore.value.answered;
      const before = unanswered ? wordsBefore.value.words : current.mineWords;
      setWordsBefore({ key, value: { number: current.number, words: before, answered: false } });
      return send<StoredWords>(
        'words',
        current,
        body,
        (read) => read.kind === 'word-cloud' && holdsWords(read.mineWords, words, before),
        (held, stored) =>
          held.kind === 'word-cloud' ? { ...held, mineWords: stored.words } : held,
      );
    },
    [current, send, sending, key, wordsBefore],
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
    // A failed read takes the card away, so its failure shows only while there is no card.
    error: (!current && readFailure?.key === key ? readFailure.value : null) ?? unsent,
    sending,
    late: lateHere !== null && !!current && !lateHere.holds(current),
    wordsBefore:
      wordsBefore?.key === key && wordsBefore.value.number === current?.number
        ? wordsBefore.value.words
        : undefined,
    timedOut:
      current?.phase === 'closed' && timedRound?.key === key && timedRound.value === current.number,
    sendWords,
    sendText,
    reread,
  };
}
