import {
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ComponentProps,
  type ReactElement,
  type ReactNode,
} from 'react';
import { ApiError } from '../../api/client';
import { NO_SESSION, TOO_MANY_ATTEMPTS } from '../../guest/guestView';
import { useT } from '../../i18n/useT';
import type { RoundClock } from '../../time/types';
import { useGuestLanguageCode } from '../../guest/language/GuestLanguageContext';
import {
  SLOW_JITTER_MS,
  THROTTLED_RETRY_MS,
  type AudiencePolls,
  type AudienceStatus,
} from '../../guest/useAudience';
import type { GuestPollView, MyAnswer, PollActivity, PollTally } from '../types';
import type { PollCard } from './PollCard';
import { getGuestPoll, putPollAnswer } from './pollApi';
import { pollErrorText, type PollFailure } from './pollErrorText';
import { retryWait } from './retryWaits';
import { PollAnswerContext, type PollAnswer } from './usePollAnswer';

export type PollBarsSeen = { round: string; counts: number[]; answered: number };

export type PollCardProps = ComponentProps<typeof PollCard>;

type LiveProps = {
  // The join code: GET /api/join/{code}/poll and PUT /api/join/{code}/poll/answer (pollApi.ts).
  code: string;
  // Told the counts this guest may see, or null.
  onBars?(bars: PollBarsSeen | null): void;
  // Told whether this guest has anything picked.
  onPicked?(picked: boolean): void;
  // The poll on screen, from the audience state. A new round, phase or roomSeesCounts means a fresh read.
  activity: PollActivity;
  // The audience connection's status: reconnecting or offline with an unsent pick is 'queued'.
  status: AudienceStatus;
  // The audience connection's poll side: every pollTally it receives (polls.onTally), and WatchPoll on that same
  // connection (polls.watchPoll), to call once the guest has answered an afterAnswer poll and again each time status
  // comes back to 'live' after a reconnect. A tally with null counts never clears counts already held for the round.
  polls: AudiencePolls;
};

export type PollAnswerLiveProps = LiveProps &
  (
    | { children: ReactNode; renderCard?: undefined }
    // renderCard draws instead of the child card, from the child's own props.
    | {
        children: ReactElement<PollCardProps>;
        renderCard(card: PollCardProps): ReactNode;
      }
  );

// The hub's own refusal (not_answered or any other code), as opposed to the connection's failure.
const isHubException = (error: unknown) =>
  error instanceof Error && error.message.includes('HubException:');

// A failed call as the code the card words at render: an ApiError's code or rule (the body's error), or a call that
// never reached the server.
function failureOf(error: unknown): PollFailure {
  return error instanceof ApiError ? { kind: 'refused', code: error.message } : { kind: 'network' };
}

type Held = Omit<PollAnswer, 'toggle' | 'send' | 'clear' | 'error'> & {
  // The failure, not its sentence: PollAnswerLive words it at render, so it re-words on a language change.
  failure: PollFailure | null;
};

const samePicks = (a: number[], b: number[]) =>
  a.length === b.length && a.every((p, i) => p === b[i]);

// One guest's answer to one poll card, kept outside React so its rules read top to bottom. PollAnswerLive starts it,
// tells it each activity and status, and renders its snapshot.
//
// - Reads (GET): on start, when the round, phase or roomSeesCounts changes, after a reconnect (when it first watches
//   the poll if this guest has answered an afterAnswer poll), and once more after a first watch resolves. Only the
//   newest read is applied, and a read never moves mine back within a round. 'loading' runs from start until the first
//   read lands, and after a reconnect until the re-read lands. A failed read shows its sentence; the next activity
//   change or reconnect reads again.
// - Tallies: only for the activity's round; one with null counts keeps the counts held for that round.
// - Sends (PUT), for the current round only. Its invariants: at most one PUT is out (known by its token); the latest
//   unsent pick wins (`pending`, coalescing arrow keys walking the radios); nothing crosses a round (a round change
//   forgets the PUT out, the pending pick and the old round's state); mine only moves forward. Pick one sends on
//   toggle, pick several on send(); the first tap is never delayed, and a pick the server already holds sends nothing.
//   A pick made while not live, or whose call never reached the server, is 'queued'. It goes after a read, on the
//   reconnect or after a wait (retryWait) while the hub still says live, if the round never closed, and the state
//   stays 'queued' until it is sent, refused or closed. That read also says whether the server has it already, or
//   holds an answer this card never sent (then 'conflict'). A 409 that holds this card's own earlier try sends again
//   over it; any other keeps the picks, takes mine from the current view and is 'conflict'. Anything else is 'failed' with one of a failure
//   the card words (pollErrorText), never a code or a platform message.
class AnswerSession {
  private held: Held = {
    picks: [],
    mine: null,
    tally: null,
    joinedLate: false,
    state: 'loading',
    failure: null,
    elsewhere: false,
  };
  private readonly listeners = new Set<() => void>();
  private active = false;
  private stopTallies: (() => void) | null = null;
  private reads = 0;
  // The PUT out, by its token: a response whose token isn't this one's is from a forgotten PUT and is ignored.
  private out: number | null = null;
  private puts = 0;
  // The latest pick not yet sent in this round: made while a PUT was out, or while the connection was away.
  private pending: number[] | null = null;
  // While a pick waits for the connection: the revision the server held when it started to wait.
  private since: number | null = null;
  // The poll left 'open' while a pick waited: it is not sent, even if the round opens again.
  private shut = false;
  // What this card has PUT in this round, and over which revision, to tell its own late answer from one given
  // elsewhere.
  private tried: { picks: number[]; revision: number }[] = [];
  private failures = 0;
  private retry: ReturnType<typeof setTimeout> | null = null;
  // Whether this connection is in the round's results group. Each change of connection or round starts a new watch;
  // a refused watch is tried again at the next accepted answer or reconnect.
  private watch: 'none' | 'pending' | 'watching' | 'refused' = 'none';
  private watches = 0;
  // The language the phone reads in (SW-883): every read and send carries it. Set on each render.
  private language: string | null = null;
  // The round's clock as last heard, whether the pending pick waited for the connection to come back, and the closesAt
  // the late line was said for.
  private clock: RoundClock | undefined;
  private waited = false;
  private lateFor: number | undefined;

  readonly readIn = (language: string | null) => {
    this.language = language;
  };

  constructor(
    readonly code: string,
    readonly polls: AudiencePolls,
    private activity: PollActivity,
    private status: AudienceStatus,
  ) {
    this.clock = activity.clock;
    if (this.clock) this.held = { ...this.held, timed: true };
  }

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  readonly snapshot = () => this.held;

  // Subscribes to tallies first, then reads, so no tally falls between the read and the subscription.
  start() {
    this.active = true;
    this.stopTallies = this.polls.onTally(this.onTally);
    this.read(false);
    return () => {
      this.active = false;
      this.stopTallies?.();
      this.stopTallies = null;
      this.reads += 1;
      this.out = null;
      this.drop();
      this.forgetWatch();
    };
  }

  // The activity and status as the audience connection has them now.
  follow(activity: PollActivity, status: AudienceStatus) {
    const before = this.activity;
    const was = this.status;
    this.activity = activity;
    this.status = status;
    if (!this.active || (before === activity && was === status)) return;
    const newRound = activity.round !== before.round;
    // An open round's clock is taken as it is, none included: it can come back without its limit. Once it has closed,
    // the last one heard stays.
    this.clock =
      newRound || activity.phase === 'open' ? activity.clock : (activity.clock ?? this.clock);

    // The hub forgets the results group when the connection drops, and a new round has its own group.
    if (status !== 'live' || newRound) this.forgetWatch();
    if (status !== 'live') this.stopRetry();
    if (activity.phase !== 'open' && this.pending !== null) this.shut = true;
    // Nothing crosses a round: the old round's PUT, pending pick, answer and state are forgotten.
    if (newRound) {
      this.out = null;
      this.drop();
      this.tried = [];
      this.set({
        picks: [],
        mine: null,
        tally: null,
        joinedLate: false,
        late: false,
        ...(this.held.state === 'loading' ? {} : { state: 'idle', failure: null }),
      });
    }

    const back = status === 'live' && was !== 'live' && (was !== 'connecting' || this.pending);
    const timed = this.clock !== undefined;
    if (timed !== !!this.held.timed) this.set({ timed });
    this.reopened();
    if (activity.phase === 'closed' && this.held.state === 'conflict') this.closedFirst();
    if (back && this.pending !== null) this.waited = true;
    if (back) this.read(true);
    else if (
      newRound ||
      activity.phase !== before.phase ||
      activity.roomSeesCounts !== before.roomSeesCounts
    )
      this.read(false);
    void this.watchIfAnswered(true);
  }

  readonly toggle = (position: number) => {
    const { activity } = this;
    if (this.held.state === 'loading' || activity.phase !== 'open') return;
    if (activity.pick === 'one') {
      this.set({ picks: [position] });
      this.submit([position]);
      return;
    }
    const picks = this.held.picks;
    if (picks.includes(position)) this.set({ picks: picks.filter((p) => p !== position) });
    else if (activity.max === null || picks.length < activity.max)
      this.set({ picks: [...picks, position].sort((a, b) => a - b) });
  };

  readonly send = () => {
    if (this.held.state === 'loading' || this.activity.phase !== 'open') return;
    this.submit(this.held.picks);
  };

  // Two callers, one rule (SW-271 D3). PollConflict's Clear, or with a failed or queued pick: the unsent pick is
  // dropped and the card shows what the server holds for this guest in the round, mine's picks or nothing, idle.
  // PollFoot's "Change my answer" after a send: the sent picks stay ticked, so nothing changes; the guest edits them
  // and Send comes back once they differ from mine.
  readonly clear = () => {
    const { state, mine } = this.held;
    if (state !== 'conflict' && state !== 'failed' && state !== 'queued') return;
    this.drop();
    this.set({ picks: mine?.picks ?? [], state: 'idle', failure: null });
  };

  private readonly onTally = (tally: PollTally) => {
    if (!this.active || tally.round !== this.activity.round) return;
    this.set({ tally: this.merged(tally) });
  };

  // A tally with null counts keeps the counts held for its round. (Whether the card may draw them is PollCard's, from
  // the server's fields, not from whether counts are held here.)
  private merged(tally: PollTally | null): PollTally | null {
    if (tally === null) return this.held.tally;
    const held = this.held.tally;
    if (tally.counts !== null || held?.round !== tally.round || held.counts === null) return tally;
    return { ...tally, counts: held.counts };
  }

  // mine only moves forward within the round: a view read before an accepted PUT carries a lower revision.
  private forward(mine: MyAnswer | null): MyAnswer | null {
    const held = this.held.mine;
    return held !== null && (mine?.revision ?? 0) < held.revision ? held : mine;
  }

  private read(afterReconnect: boolean) {
    const read = ++this.reads;
    // A waiting pick keeps saying so.
    if (afterReconnect && this.out === null && this.since === null)
      this.set({ state: 'loading', failure: null });
    const watched = afterReconnect ? this.watchIfAnswered(false) : Promise.resolve();
    void watched
      .then(() => getGuestPoll(this.code, this.language))
      .then(
        (view) => {
          if (this.active && read === this.reads) this.landed(view);
        },
        (error: unknown) => {
          if (!this.active || read !== this.reads) return;
          if (this.pending !== null) {
            this.readFailedWaiting(error);
            return;
          }
          // A failed read never hides a send in progress or a conflict; the next change or reconnect reads again.
          const { state } = this.held;
          if (state === 'sending' || state === 'queued' || state === 'conflict') return;
          this.set({ state: 'failed', failure: failureOf(error) });
        },
      );
  }

  // A read for a waiting pick failed: it goes on waiting, unless the server no longer knows this talk or this guest.
  private readFailedWaiting(error: unknown) {
    const code = error instanceof ApiError ? error.message : null;
    if (code === NO_SESSION || code === 'no_guest') {
      this.drop();
      this.set({ state: 'failed', failure: failureOf(error) });
      return;
    }
    if (this.out !== null) return;
    this.set({ state: 'queued', failure: null });
    this.readLater(code);
  }

  // Reads again after a wait, which then sends the waiting pick. A dropped connection waits for the reconnect instead.
  private readLater(code: string | null = null) {
    this.stopRetry();
    if (this.status !== 'live') return;
    const ms =
      code === TOO_MANY_ATTEMPTS
        ? THROTTLED_RETRY_MS + Math.floor(Math.random() * SLOW_JITTER_MS)
        : retryWait(this.failures++);
    this.retry = setTimeout(() => this.read(false), ms);
  }

  // Whether the server's answer is one of this card's own tries, arrived after all.
  private isOwn(answer: MyAnswer) {
    return this.tried.some(
      (t) => answer.revision === t.revision + 1 && samePicks(t.picks, answer.picks),
    );
  }

  // The state while a PUT is out: a retry goes on saying it waits.
  private outState() {
    return this.since === null ? 'sending' : 'queued';
  }

  private stopRetry() {
    if (this.retry !== null) clearTimeout(this.retry);
    this.retry = null;
  }

  // Forgets the waiting pick.
  private drop() {
    this.stopRetry();
    this.pending = null;
    this.since = null;
    this.shut = false;
    this.waited = false;
    this.failures = 0;
  }

  // Applies a read: mine (never backwards), the tally and joinedLate when it is about the activity's round. Then a
  // pending pick goes if the round is still open (after the PUT out, if any), or is dropped as failed.
  private landed(view: GuestPollView) {
    const same = (view.activity?.round ?? null) === this.activity.round;
    const mine = same ? this.forward(view.mine) : this.held.mine;
    const { state, picks } = this.held;
    this.set({
      mine,
      tally: same ? this.merged(view.tally) : this.held.tally,
      joinedLate: same && view.joinedLate,
      picks: picks.length === 0 && this.pending === null ? (mine?.picks ?? []) : picks,
      ...(state === 'loading' ? { state: 'idle', failure: null } : {}),
    });
    void this.watchIfAnswered(true);

    const { pending, since } = this;
    if (pending === null || this.status !== 'live') return;
    this.stopRetry();
    // An answer that waited offline on a round with a clock goes even when the round has closed: only the server knows
    // whether it was in time (C3).
    const timed = (view.activity?.clock ?? this.clock) !== undefined;
    const open = view.activity?.phase === 'open' && !this.shut;
    // The server has it already, such as when only the response was lost.
    if (this.out === null && mine !== null && samePicks(pending, mine.picks)) {
      this.drop();
      // Picks changed while it waited stay, for Send.
      this.set({
        picks: samePicks(picks, pending) ? mine.picks : picks,
        state: 'idle',
        failure: null,
      });
    } else if (!same || (!open && !(this.waited && timed))) {
      this.drop();
      this.closedFirst(mine);
    } else if (this.out !== null) this.set({ state: this.outState(), failure: null });
    else if (since !== null && mine !== null && mine.revision > since && !this.isOwn(mine)) {
      // A newer answer than the waiting one, given elsewhere: the guest says which stands, unless the round has closed.
      this.drop();
      if (view.activity?.phase === 'open')
        this.set({ state: 'conflict', failure: null, elsewhere: true });
      else this.closedFirst(mine);
    } else this.flush();
  }

  private submit(picks: number[]) {
    if (this.activity.round === null) return;
    this.pending = picks;
    this.waited = false;
    const waiting = this.since !== null;
    if (this.status !== 'live') {
      this.since ??= this.held.mine?.revision ?? 0;
      this.set({ state: 'queued', failure: null });
    } else if (waiting) {
      // An earlier try may have arrived, so look before sending.
      this.set({ state: 'queued', failure: null });
      this.read(false);
    } else this.flush();
  }

  // The server already holds these picks: they count, however this phone learnt it.
  private holds(picks: number[]) {
    const { mine } = this.held;
    return mine !== null && samePicks(picks, mine.picks);
  }

  // The pick missed the round's time: the card shows what counts, and says why.
  private tooLate(closesAt: number | undefined) {
    this.lateFor = closesAt;
    this.set({ picks: this.held.mine?.picks ?? [], late: true, state: 'idle', failure: null });
    this.reopened();
  }

  // The round closed before the pick was saved: the card shows what counts, and there is nothing to ask again.
  private closedFirst(mine = this.held.mine) {
    this.set({
      picks: mine?.picks ?? [],
      state: 'failed',
      failure: { kind: 'closedBeforeSent' },
    });
  }

  // Coming back to a poll reopens the same round with its time again, or with no limit, so what was late
  // then can be answered.
  private reopened() {
    const { phase, clock } = this.activity;
    if (!this.held.late || phase !== 'open') return;
    if (clock === undefined || this.lateFor === undefined || clock.closesAt > this.lateFor)
      this.set({ late: false });
  }

  // Sends the pending pick when nothing is out and the connection is live. A pick the server holds sends nothing.
  private flush() {
    if (this.out !== null || this.pending === null || this.status !== 'live') return;
    const picks = this.pending;
    this.pending = null;
    if (this.holds(picks)) {
      this.drop();
      this.set({ state: 'idle', failure: null });
      return;
    }
    this.put(picks);
  }

  private put(picks: number[]) {
    const round = this.activity.round!;
    const revision = this.held.mine?.revision ?? 0;
    const token = ++this.puts;
    this.out = token;
    const closesAt = this.clock?.closesAt;
    const waited = this.waited && this.clock !== undefined;
    this.waited = false;
    this.tried.push({ picks, revision });
    this.set({ state: this.outState(), failure: null });
    putPollAnswer(this.code, { round, picks, revision }, this.language).then(
      (outcome) => {
        if (!this.active || this.out !== token) return;
        this.out = null;
        if (outcome.type === 'stale') {
          const latest = this.pending ?? picks;
          const same = (outcome.current.activity?.round ?? null) === round;
          const theirs = same ? outcome.current.mine : null;
          // Nothing to ask again when the server already holds this pick.
          if (theirs !== null && samePicks(theirs.picks, picks)) {
            this.accepted(theirs, picks);
            return;
          }
          // The guest's own earlier try is no conflict: the latest pick goes over it.
          if (
            theirs !== null &&
            theirs.revision > revision &&
            !outcome.late &&
            outcome.current.activity?.phase === 'open' &&
            this.isOwn(theirs)
          ) {
            this.pending ??= picks;
            this.set({ mine: this.forward(theirs) });
            if (this.status === 'live') this.flush();
            else {
              this.since ??= theirs.revision;
              this.set({ state: 'queued', failure: null });
            }
            return;
          }
          // The card asks again with the latest pick kept; nothing more goes by itself.
          this.drop();
          this.set({
            mine: same ? this.forward(outcome.current.mine) : this.held.mine,
            tally: same ? this.merged(outcome.current.tally) : this.held.tally,
            joinedLate: same && outcome.current.joinedLate,
            state: 'conflict',
            failure: null,
            elsewhere:
              same &&
              (theirs?.revision ?? 0) !== revision &&
              !(theirs !== null && this.isOwn(theirs)),
          });
          const closed =
            this.activity.phase === 'closed' || outcome.current.activity?.phase === 'closed';
          // A refusal for time, for a closed round, or of an answer that waited, can be about picks an earlier send
          // already delivered.
          if ((outcome.late || waited || closed) && this.holds(latest)) {
            this.set({ picks: latest, state: 'idle' });
            void this.watchIfAnswered(true);
          } else if (outcome.late)
            this.tooLate(outcome.current.activity?.clock?.closesAt ?? closesAt);
          else if (closed) this.closedFirst();
        } else this.accepted(outcome.answer, picks);
      },
      (error: unknown) => {
        if (!this.active || this.out !== token) return;
        this.out = null;
        if (error instanceof ApiError) {
          this.drop();
          this.set({ state: 'failed', failure: failureOf(error) });
        } else {
          // The call never reached the server, or its answer never reached the phone: the latest pick waits.
          this.pending = this.pending ?? picks;
          this.since ??= revision;
          this.waited = waited;
          this.set({ state: 'queued', failure: null });
          this.readLater();
        }
      },
    );
  }

  private accepted(answer: MyAnswer, sent: number[]) {
    this.stopRetry();
    this.since = null;
    this.shut = false;
    this.failures = 0;
    const picks = this.held.picks;
    this.set({
      mine: this.forward(answer),
      picks: this.pending === null && samePicks(picks, sent) ? answer.picks : picks,
    });
    if (this.pending !== null) {
      if (this.status === 'live') this.flush();
      else this.set({ state: 'queued', failure: null });
      return;
    }
    this.set({ state: 'idle', failure: null });
    // An accepted answer is the moment a refused watch is tried again.
    if (this.watch === 'refused') this.watch = 'none';
    void this.watchIfAnswered(true);
  }

  // Joins the round's results group once this guest has an answer in an open afterAnswer round, and resolves when the
  // hub has answered either way. A refusal shows nothing (the answer was accepted; only live counts are missing) and
  // waits for the next accepted answer or reconnect; a dropped connection is the reconnect's. With reRead, a watch that
  // succeeds reads once more, because WatchPoll brings no tally and a quiet room may not send one soon.
  private watchIfAnswered(reRead: boolean): Promise<void> {
    const { activity } = this;
    if (
      this.watch !== 'none' ||
      this.status !== 'live' ||
      activity.results !== 'afterAnswer' ||
      activity.phase !== 'open' ||
      this.held.mine === null
    )
      return Promise.resolve();
    const watch = ++this.watches;
    this.watch = 'pending';
    return this.polls.watchPoll().then(
      () => {
        if (watch !== this.watches) return;
        this.watch = 'watching';
        if (reRead && this.active) this.read(false);
      },
      (error: unknown) => {
        if (watch === this.watches) this.watch = isHubException(error) ? 'refused' : 'none';
      },
    );
  }

  private forgetWatch() {
    this.watches += 1;
    this.watch = 'none';
  }

  private set(change: Partial<Held>) {
    this.held = { ...this.held, ...change };
    for (const listener of [...this.listeners]) listener();
  }
}

// The guest's answer to the poll on screen, for the card under it (V6): the real provider behind usePollAnswer.
export function PollAnswerLive({
  code,
  activity,
  status,
  polls,
  onBars,
  onPicked,
  ...card
}: PollAnswerLiveProps) {
  const [session, setSession] = useState(() => new AnswerSession(code, polls, activity, status));
  if (session.code !== code || session.polls !== polls)
    setSession(new AnswerSession(code, polls, activity, status));

  const language = useGuestLanguageCode();
  useEffect(() => {
    session.readIn(language);
  }, [session, language]);
  useEffect(() => session.start(), [session]);
  useEffect(() => session.follow(activity, status), [session, activity, status]);

  const held = useSyncExternalStore(session.subscribe, session.snapshot);
  // The counts the card draws, for the slide above it: the same rule as PollCard's bars.
  const { mine, tally } = held;
  const shown = tally?.counts && (mine !== null || activity.phase === 'closed') ? tally : null;
  useEffect(() => {
    onBars?.(
      shown === null
        ? null
        : { round: shown.round, counts: shown.counts!, answered: shown.answered },
    );
  }, [onBars, shown]);
  // Whether anything is picked, for the reconnecting banner.
  const picked = held.picks.length > 0;
  useEffect(() => {
    onPicked?.(picked);
    return () => onPicked?.(false);
  }, [onPicked, picked]);
  const t = useT();
  const answer = useMemo<PollAnswer>(() => {
    const { failure, ...rest } = held;
    return {
      ...rest,
      error: failure === null ? null : pollErrorText(failure, t),
      toggle: session.toggle,
      send: session.send,
      clear: session.clear,
    };
  }, [held, session, t]);
  return (
    <PollAnswerContext value={answer}>
      {card.renderCard ? card.renderCard(card.children.props) : card.children}
    </PollAnswerContext>
  );
}
