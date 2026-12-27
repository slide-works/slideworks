import { ApiError } from '../../api/client';
import { NO_SESSION, TOO_MANY_ATTEMPTS } from '../../guest/guestView';
import {
  SLOW_JITTER_MS,
  THROTTLED_RETRY_MS,
  type AudiencePolls,
  type AudienceStatus,
} from '../../guest/useAudience';
import {
  getGuestQuestion,
  putQuestionAnswer,
  type GuestQuestionView,
  type QuestionAnswer,
  type QuestionTally,
} from '../../polls/guest/pollApi';
import type { PollFailure } from '../../polls/guest/pollErrorText';
import { retryWait } from '../../polls/guest/retryWaits';
import type { PollActivity, PollTally } from '../../polls/types';
import type { RoundClock } from '../../time/types';
import type { GuessStanding } from './inputs';

// What the guest has filled in: one place for each value the server takes, null where nothing is chosen. A type whose
// answer grows, like a ranking, has a shorter draft and no nulls.
export type QuestionDraft = readonly (number | null)[];

// What the session needs from the question's type, which it doesn't know itself.
export type QuestionInputRules = {
  // The empty draft.
  start(): QuestionDraft;
  // Whether the draft can be sent. A ready draft has no nulls.
  ready(draft: QuestionDraft): boolean;
};

// Where the phone's answer is: one name for each state the card shows.
export type QuestionAnswerState =
  // From mount and from each new question until a read about it lands, however many tries that takes, and after a
  // reconnect until the re-read lands or fails.
  | 'loading'
  // The round is a draft: nobody has opened the question.
  | 'notOpen'
  // Open, and the draft can be changed and sent.
  | 'choosing'
  // A PUT is out.
  | 'sending'
  // Sent while offline or reconnecting: it goes when the connection is back, if the round is still open. edit() takes
  // it back.
  | 'queued'
  // A 409 came back. The draft is kept and the card asks again: send() or clear().
  | 'conflict'
  // A send that was refused or failed, or an unsent answer whose question closed. `failure` says which. A failed read
  // is never this.
  | 'failed'
  // The server holds the answer. edit() unlocks it.
  | 'sent'
  | 'closedSent'
  // Closed with a draft that was filled in, but not enough to send.
  | 'closedPartDone'
  // Closed with a draft that could have been sent, and Send was never tapped.
  | 'closedNotSent'
  | 'closedUntouched'
  // Closed, with no answer, and this guest joined after it closed.
  | 'joinedLate';

export type QuestionAnswerView = {
  state: QuestionAnswerState;
  // What the input shows: the sent values while they are locked, else what the guest is filling in.
  draft: QuestionDraft;
  // Whether send() would take the draft.
  ready: boolean;
  // Whether change() is ignored.
  locked: boolean;
  // Which question of this session the view is about: a new one for each new question or round, and the same when a
  // draft round opens or the slide is renumbered within a round. It changes together with `activity`.
  question: number;
  // The activity the rest of this view was worked out from. Draw ask and texts from here, not from a newer one the
  // session hasn't been told of yet, so they always fit the draft.
  activity: PollActivity;
  // The answer the server holds for this guest in the round. It counts whatever the state says: in 'failed', a mine
  // that isn't null is an earlier answer, shown in draft, and the change to it is what didn't go. A null mine means
  // nothing of this guest's is counted.
  mine: QuestionAnswer | null;
  // The latest tally for the round. A tally with a null room never clears a room already held.
  tally: QuestionTally | null;
  // Where this guest's guess stands, for the real number that `activity` shows. Null until a read brings it.
  guess: GuessStanding | null;
  // In 'conflict': the guest's answer was changed from somewhere else, not the question.
  elsewhere: boolean;
  // Set when state is 'failed', else null. Words it at render, so it follows a language change.
  failure: PollFailure | null;
  // An answer of this round came after its time ran out: the input locks and the card says so. Absent
  // means no.
  late?: boolean;
  // Why the read this card is still waiting for was refused for good: no_guest, or no_session once the phone is live.
  // It is not a failed send, so show it on its own, without "Your answer wasn't sent." Show it only while the state is
  // 'loading': in 'notOpen' the card draws only the not-open note, and the session reads again when the question opens.
  // Null for every failure that is read again after a wait.
  readRefusal: PollFailure | null;
};

// Runs something after a wait, and returns what cancels it.
export type Later = (run: () => void, ms: number) => () => void;

const afterTimeout: Later = (run, ms) => {
  const timer = setTimeout(run, ms);
  return () => clearTimeout(timer);
};

type Held = {
  loading: boolean;
  // A read about this round has landed.
  known: boolean;
  // No read about this round has landed, and one has failed.
  missed: boolean;
  // What last happened to a send. The state the card shows is worked out from this and the activity.
  status: 'idle' | 'sending' | 'queued' | 'conflict' | 'failed';
  // Null until the guest changes something, so the empty draft follows the question the phone has now.
  draft: QuestionDraft | null;
  // The guest is filling in or changing an answer, so a held one doesn't lock the input.
  editing: boolean;
  // Send was tapped and the server doesn't hold that answer yet.
  unsent: boolean;
  mine: QuestionAnswer | null;
  tally: QuestionTally | null;
  // The standing a read brought, with the real number it was worked out from.
  standing: { answer: number; result: GuessStanding } | null;
  joinedLate: boolean;
  elsewhere: boolean;
  late: boolean;
  failure: PollFailure | null;
  readRefusal: PollFailure | null;
};

// The GET's refusal for a phone the server doesn't know as a guest (no guest cookie).
const NO_GUEST = 'no_guest';

const CLOSED_BEFORE_SENT: PollFailure = { kind: 'closedBeforeSent' };

// The waits before reading again after a read that didn't do its job. The last one repeats. Each is taken from half to
// one and a half times over, so a room of phones spreads out.
const REREAD_WAITS_MS = [1000, 2000, 5000, 10000, 30000];

// The longest wait before reading this guest's standing, once a guess's real number is shown.
const STANDING_WAIT_MS = 3000;

const EMPTY_ROUND = {
  loading: true,
  known: false,
  missed: false,
  status: 'idle',
  draft: null,
  editing: false,
  unsent: false,
  mine: null,
  tally: null,
  standing: null,
  joinedLate: false,
  elsewhere: false,
  late: false,
  failure: null,
  readRefusal: null,
} as const;

const sameValues = (a: QuestionDraft, b: QuestionDraft) =>
  a.length === b.length && a.every((v, i) => v === b[i]);

const sameView = (a: QuestionAnswerView, b: QuestionAnswerView) =>
  a.state === b.state &&
  a.ready === b.ready &&
  a.locked === b.locked &&
  a.question === b.question &&
  a.activity === b.activity &&
  a.mine === b.mine &&
  a.tally === b.tally &&
  a.guess === b.guess &&
  a.elsewhere === b.elsewhere &&
  a.failure === b.failure &&
  a.late === b.late &&
  a.readRefusal === b.readRefusal &&
  sameValues(a.draft, b.draft);

// The hub's own refusal, as opposed to the connection's failure.
const isHubException = (error: unknown) =>
  error instanceof Error && error.message.includes('HubException:');

function failureOf(error: unknown): PollFailure {
  return error instanceof ApiError ? { kind: 'refused', code: error.message } : { kind: 'network' };
}

// One guest's answer to one question card, kept outside React. It follows the poll's session (PollAnswerLive): the same
// reads, one PUT at a time, nothing crosses a round, a 409 asks again, an offline answer or one whose call never
// arrived waits, and the same results group. What differs: the draft and the sent answer are two things, values keep the order they were given, and a
// failed read is never shown as a failed answer: until one has landed the card is loading and the session reads again,
// after a backoff that nothing the card calls cuts short. After no_session or no_guest there is no timer, only a read when
// the connection comes back, the question opens or a new round starts: the server counts each no_session against everyone
// on the same network.
//
// The card calls connect() once, follow() with each slide, activity, status and rules, readIn() with the phone's
// language, and renders snapshot(), which changes only when subscribers are told.
export class QuestionAnswerSession {
  private held: Held = EMPTY_ROUND;
  private shown: QuestionAnswerView;
  private readonly listeners = new Set<() => void>();
  private active = false;
  private reads = 0;
  private question = 0;
  // The reads that failed in a row, and what cancels the wait for the next.
  private misses = 0;
  private cancelReread: (() => void) | null = null;
  // The read for this guest's standing has had its wait, or is in it, for the real number shown now.
  private asked = false;
  private cancelStanding: (() => void) | null = null;
  // The last read was refused for good: only a return to live, an opening or a new round reads again.
  private refused = false;
  // The PUT out, by its token: a response with another token is from a forgotten PUT and is ignored.
  private out: number | null = null;
  private puts = 0;
  // While an answer waits for the connection: the revision the server held when it started to wait.
  private since: number | null = null;
  // The question left 'open' while an answer waited: it is not sent, even if the round opens again.
  private shut = false;
  // What this card has PUT in this round, and over which revision, to tell its own late answer from one given
  // elsewhere.
  private tried: { values: number[]; revision: number }[] = [];
  private failures = 0;
  private watch: 'none' | 'pending' | 'watching' | 'refused' = 'none';
  private watches = 0;
  private language: string | null = null;
  // The round's clock as last heard, whether the waiting answer waited for the connection to come back, and the
  // closesAt the late line was said for.
  private clock: RoundClock | undefined;
  private waited = false;
  private lateFor: number | undefined;

  constructor(
    readonly code: string,
    readonly polls: AudiencePolls,
    // The slide the activity is on. Rounds in draft have no id, so this tells two of them apart.
    private slide: number,
    private activity: PollActivity,
    private status: AudienceStatus,
    private rules: QuestionInputRules,
    private readonly later: Later = afterTimeout,
    // From 0 up to 1, for the wait that spreads a room's reads out.
    private readonly random: () => number = () => Math.random(),
  ) {
    this.clock = activity.clock;
    this.shown = this.view();
  }

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  readonly snapshot = () => this.shown;

  readonly readIn = (language: string | null) => {
    this.language = language;
  };

  // Subscribes to tallies first, then reads. Returns what undoes it.
  readonly connect = () => {
    this.active = true;
    const stopTallies = this.polls.onTally(this.onTally);
    this.read(false);
    return () => {
      this.active = false;
      stopTallies();
      this.reads += 1;
      this.dropReread();
      this.dropStanding();
      this.out = null;
      this.forgetWatch();
    };
  };

  follow(slide: number, activity: PollActivity, status: AudienceStatus, rules: QuestionInputRules) {
    const before = this.activity;
    const was = this.status;
    const slideBefore = this.slide;
    this.slide = slide;
    this.activity = activity;
    this.status = status;
    this.rules = rules;
    const newRound =
      activity.round !== before.round || (activity.round === null && slide !== slideBefore);
    // An open round's clock is taken as it is, none included: it can come back without its limit. Once it has closed,
    // the last one heard stays.
    this.clock =
      newRound || activity.phase === 'open' ? activity.clock : (activity.clock ?? this.clock);
    // Opening a draft round is a new round to read, but the same question on the card.
    const sameQuestion =
      before.round === null && slide === slideBefore && activity.number === before.number;
    // The real number was shown, hidden or changed: what is known and asked about the last one is over.
    if (newRound || activity.answer !== before.answer) {
      this.dropStanding();
      if (this.held.standing !== null && this.held.standing.answer !== activity.answer)
        this.held = { ...this.held, standing: null };
    }
    if (newRound) {
      if (!sameQuestion) this.question += 1;
      this.out = null;
      this.stopWaiting();
      this.tried = [];
      // A read still out is about the last question.
      this.reads += 1;
      this.misses = 0;
      this.refused = false;
      this.dropReread();
      this.set(EMPTY_ROUND);
    } else {
      if (activity.phase !== 'open' && this.held.status === 'queued') this.shut = true;
      this.reopened();
      this.publish();
    }
    if (!this.active) return;

    const changed = before !== activity || was !== status;
    if (status !== 'live' || newRound) this.forgetWatch();

    const becameLive = status === 'live' && was !== 'live';
    if (becameLive) {
      this.refused = false;
      this.set({ readRefusal: null });
    }
    // The first time the phone joins, the read made on the way is enough, unless it never landed.
    const back =
      becameLive && (was !== 'connecting' || this.held.status === 'queued' || !this.held.known);
    const moved =
      activity.phase !== before.phase || activity.roomSeesCounts !== before.roomSeesCounts;
    // A no_session can be a moment early, so an opening reads even after a refusal.
    const opened = activity.phase === 'open' && before.phase !== 'open';
    if (back && this.held.status === 'queued') this.waited = true;
    if (back) this.read(true);
    else if (newRound || opened || (moved && !this.refused)) this.read(false);
    if (changed) void this.watchIfAnswered(true);
  }

  // The input's new draft. Ignored while it is locked.
  readonly change = (draft: QuestionDraft) => {
    if (!this.shown.locked) this.set({ draft, editing: true });
  };

  // Send, Send it and Send again. Values the server already holds send nothing and lock.
  readonly send = () => {
    if (this.shown.locked || !this.shown.ready) return;
    // A ready draft has no nulls.
    const values = this.shown.draft as number[];
    const { mine } = this.held;
    this.stopWaiting();
    if (mine !== null && sameValues(values, mine.values)) this.settled();
    else if (this.status !== 'live') {
      this.since = mine?.revision ?? 0;
      this.set({ draft: values, editing: true, unsent: true, status: 'queued', failure: null });
    } else this.put(values);
  };

  // Clear: drops an unsent draft, for the sent answer or an empty one.
  readonly clear = () => {
    const { state } = this.shown;
    if (state !== 'conflict' && state !== 'failed' && state !== 'queued') return;
    this.out = null;
    this.stopWaiting();
    this.set({ draft: null, editing: false, unsent: false, status: 'idle', failure: null });
  };

  // Change my answer: unlocks the sent values as the draft. On a waiting answer it keeps the draft and takes the send
  // back, so nothing goes until Send is tapped again.
  readonly edit = () => {
    const { mine } = this.held;
    if (this.shown.state === 'queued') {
      // A retry still out no longer speaks for the card.
      this.out = null;
      this.stopWaiting();
      this.set({ unsent: false, status: 'idle' });
    } else if (this.shown.state === 'sent' && mine !== null)
      this.set({ draft: mine.values, editing: true });
  };

  private view(): QuestionAnswerView {
    const { activity, held } = this;
    const { mine, tally } = held;
    const state = this.state();
    const draft =
      mine !== null && (activity.phase === 'closed' || !held.editing)
        ? mine.values
        : (held.draft ?? this.rules.start());
    let failure: PollFailure | null = null;
    if (state === 'failed')
      failure = activity.phase === 'closed' && this.waiting() ? CLOSED_BEFORE_SENT : held.failure;
    return {
      state,
      draft,
      ready: this.rules.ready(draft),
      activity,
      question: this.question,
      locked:
        activity.phase !== 'open' ||
        held.late ||
        (state !== 'choosing' && state !== 'conflict' && state !== 'failed'),
      mine,
      tally,
      guess:
        held.standing !== null && held.standing.answer === activity.answer
          ? held.standing.result
          : null,
      elsewhere: held.elsewhere,
      failure,
      late: held.late,
      readRefusal: held.readRefusal,
    };
  }

  // Whether Send was tapped for an answer the server doesn't hold.
  private waiting() {
    const { unsent, draft, mine } = this.held;
    return unsent && (mine === null || draft === null || !sameValues(draft, mine.values));
  }

  private state(): QuestionAnswerState {
    const { activity, held } = this;
    const { status, mine, draft } = held;
    if (status === 'sending') return 'sending';
    // A draft round needs nothing from a read to say it isn't open.
    if (held.loading) return held.missed && activity.phase === 'draft' ? 'notOpen' : 'loading';
    if (activity.phase === 'draft') return 'notOpen';
    if (activity.phase === 'closed') {
      if (this.waiting()) return 'failed';
      if (mine !== null) return 'closedSent';
      if (held.joinedLate) return 'joinedLate';
      if (draft === null || sameValues(draft, this.rules.start())) return 'closedUntouched';
      return this.rules.ready(draft) ? 'closedNotSent' : 'closedPartDone';
    }
    if (status !== 'idle') return status;
    return mine !== null && !held.editing ? 'sent' : 'choosing';
  }

  private stopWaiting() {
    this.since = null;
    this.shut = false;
    this.waited = false;
    this.failures = 0;
  }

  // The server holds what the guest sent: it locks.
  private settled() {
    this.stopWaiting();
    this.set({ editing: false, unsent: false, status: 'idle', failure: null });
  }

  private holds(values: number[]) {
    const { mine } = this.held;
    return mine !== null && sameValues(values, mine.values);
  }

  // The answer missed the round's time. What was filled in stays in the input.
  private tooLate(closesAt: number | undefined) {
    this.lateFor = closesAt;
    this.stopWaiting();
    this.set({ late: true, editing: false, unsent: false, status: 'idle', failure: null });
    this.reopened();
  }

  // Coming back to a question reopens the same round with its time again, or with no limit, so what was late
  // then can be answered.
  private reopened() {
    const { phase, clock } = this.activity;
    if (!this.held.late || phase !== 'open') return;
    if (clock === undefined || this.lateFor === undefined || clock.closesAt > this.lateFor)
      this.set({ late: false });
  }

  // Whether the server's answer is one of this card's own tries, arrived after all.
  private isOwn(answer: QuestionAnswer) {
    return this.tried.some(
      (t) => answer.revision === t.revision + 1 && sameValues(t.values, answer.values),
    );
  }

  // A PUT's answer is in, however that was learnt. It is also the moment a refused watch is tried again.
  private delivered() {
    this.settled();
    if (this.watch === 'refused') this.watch = 'none';
    void this.watchIfAnswered(true);
  }

  private readonly onTally = (tally: PollTally) => {
    if (!this.active || tally.round !== this.activity.round) return;
    this.set({ tally: this.merged(tally as QuestionTally) });
  };

  private merged(tally: QuestionTally | null): QuestionTally | null {
    const held = this.held.tally;
    if (tally === null) return held;
    if (tally.room !== null || held?.round !== tally.round || held.room === null) return tally;
    return { ...tally, room: held.room };
  }

  // mine only moves forward within the round: a view read before an accepted PUT carries a lower revision.
  private forward(mine: QuestionAnswer | null): QuestionAnswer | null {
    const held = this.held.mine;
    return held !== null && (mine?.revision ?? 0) <= held.revision ? held : mine;
  }

  // A read with no standing, such as one made before the number was shown, takes none away.
  private standingOf({ activity, guess }: GuestQuestionView): Held['standing'] {
    const held = this.held.standing;
    if (guess === undefined || activity?.answer === undefined) return held;
    const same =
      held?.answer === activity.answer &&
      held.result.others === guess.others &&
      held.result.further === guess.further;
    return same ? held : { answer: activity.answer, result: guess };
  }

  // C6: a guest who answered reads the view once more when the real number is shown, for where their guess stands. The
  // whole room hears at once, so each phone waits a random time first. Once for each time the number is shown, and not at
  // all when a read has brought the standing meanwhile.
  private askStanding() {
    const { active, asked, activity, held, shown } = this;
    if (!active || asked || activity.answer === undefined || held.mine === null) return;
    if (shown.guess !== null) return;
    this.asked = true;
    this.cancelStanding = this.later(
      () => {
        this.cancelStanding = null;
        if (this.shown.guess === null) this.read(false);
      },
      Math.floor(this.random() * STANDING_WAIT_MS),
    );
  }

  private dropStanding() {
    this.cancelStanding?.();
    this.cancelStanding = null;
    this.asked = false;
  }

  private read(afterReconnect: boolean) {
    this.dropReread();
    const read = ++this.reads;
    if (afterReconnect) {
      this.misses = 0;
      // A waiting answer keeps saying so, except on a round that closed meanwhile, where it is not known to have failed.
      if (this.since === null || (this.waited && this.clock && this.activity.phase !== 'open'))
        this.set({ loading: true });
    }
    const watched = afterReconnect ? this.watchIfAnswered(false) : Promise.resolve();
    void watched
      .then(() => getGuestQuestion(this.code, this.language))
      .then(
        (view) => {
          if (this.active && read === this.reads) this.landed(view);
        },
        (error: unknown) => {
          if (this.active && read === this.reads) this.readFailed(error);
        },
      );
  }

  // Waits, then reads again: longer each time, or as long as a rate limit asks.
  private readAgain(code: string | null) {
    const step = REREAD_WAITS_MS[Math.min(this.misses, REREAD_WAITS_MS.length - 1)]!;
    const ms =
      code === TOO_MANY_ATTEMPTS
        ? THROTTLED_RETRY_MS + Math.floor(Math.random() * SLOW_JITTER_MS)
        : Math.floor(step * (0.5 + Math.random()));
    this.misses += 1;
    this.readLater(ms);
  }

  private readLater(ms: number) {
    this.dropReread();
    this.cancelReread = this.later(() => {
      this.cancelReread = null;
      this.read(false);
    }, ms);
  }

  private dropReread() {
    this.cancelReread?.();
    this.cancelReread = null;
  }

  // Once a read has landed for the round, a failed one changes nothing: the card keeps what it knows. Before that it
  // knows nothing of this guest's answer, so it stays loading. A waiting answer goes after a read, so one refused for
  // good while live fails with that refusal. Away from the connection, its return brings a read.
  private readFailed(error: unknown) {
    const code = error instanceof ApiError ? error.message : null;
    const final = code === NO_SESSION || code === NO_GUEST;
    this.refused = final;
    const { known, status } = this.held;
    const waiting = status === 'queued' && this.status === 'live';
    if (!known) {
      // Before the phone has joined, no_session only means "not joined yet".
      const told = code === NO_GUEST || (code === NO_SESSION && this.status === 'live');
      this.set({ missed: true, readRefusal: told ? failureOf(error) : null });
    } else if (final && waiting)
      this.set({ loading: false, status: 'failed', failure: failureOf(error) });
    else this.set({ loading: false });
    if (!final && (!known || waiting)) this.readAgain(code);
  }

  private landed(view: GuestQuestionView) {
    const same = (view.activity?.round ?? null) === this.activity.round;
    const before = this.held;
    // A read about another round tells nothing about this one.
    if (!before.known && !same) {
      this.readAgain(null);
      return;
    }
    this.misses = 0;
    this.refused = false;
    const mine = same ? this.forward(view.mine) : before.mine;
    this.set({
      loading: false,
      known: true,
      missed: false,
      readRefusal: null,
      mine,
      tally: same ? this.merged(view.tally) : before.tally,
      standing: same ? this.standingOf(view) : before.standing,
      joinedLate: same && view.joinedLate,
      // An answer from elsewhere never takes away what is being filled in here.
      editing: before.editing || (before.mine === null && mine !== null && before.draft !== null),
    });
    void this.watchIfAnswered(true);

    const { status, unsent, draft } = this.held;
    if (status === 'sending') return;
    // The server has it already, such as when the response to a PUT was lost.
    if (unsent && draft !== null && this.holds(draft as number[])) this.settled();
    else if (status === 'queued' && this.status === 'live') {
      const { since } = this;
      // An answer that waited offline on a round with a clock goes even when the round has closed: only the server
      // knows whether it was in time (C3).
      const timed = (view.activity?.clock ?? this.clock) !== undefined;
      const open = view.activity?.phase === 'open' && !this.shut;
      if (!same || (!open && !(this.waited && timed)))
        this.set({ status: 'failed', failure: CLOSED_BEFORE_SENT });
      // A retry is still out: its own reply settles it.
      else if (this.out !== null) return;
      // A newer answer than the waiting one, given elsewhere: the guest says which stands.
      else if (since !== null && mine !== null && mine.revision > since && !this.isOwn(mine)) {
        this.stopWaiting();
        this.set({ status: 'conflict', elsewhere: true });
      } else this.put(draft as number[]);
    }
  }

  private put(values: number[]) {
    const round = this.activity.round!;
    const revision = this.held.mine?.revision ?? 0;
    const token = ++this.puts;
    this.out = token;
    const closesAt = this.clock?.closesAt;
    const waited = this.waited && this.clock !== undefined;
    this.waited = false;
    this.tried.push({ values, revision });
    // A retry goes on saying it waits. On a round that has closed only an answer that waited is sent, and it is still on
    // its way, not failed.
    const status = this.since === null || this.activity.phase !== 'open' ? 'sending' : 'queued';
    this.set({ draft: values, editing: true, unsent: true, status, failure: null });
    putQuestionAnswer(this.code, { round, values, revision }, this.language).then(
      (outcome) => {
        if (!this.active || this.out !== token) return;
        this.out = null;
        if (outcome.type === 'stale') {
          const { current } = outcome;
          const same = (current.activity?.round ?? null) === round;
          this.set({
            mine: same ? this.forward(current.mine) : this.held.mine,
            tally: same ? this.merged(current.tally) : this.held.tally,
            joinedLate: same && current.joinedLate,
          });
          // Nothing to ask again when the server already holds these values.
          const theirs = same ? current.mine : null;
          if (this.holds(values)) this.delivered();
          else if (outcome.late) this.tooLate(current.activity?.clock?.closesAt ?? closesAt);
          // The guest's own earlier try is no conflict: the new values go over it.
          else if (
            theirs !== null &&
            theirs.revision > revision &&
            current.activity?.phase === 'open' &&
            this.isOwn(theirs)
          ) {
            if (this.status === 'live') this.put(values);
            else {
              this.since ??= theirs.revision;
              this.set({ status: 'queued' });
            }
          }
          // Its own earlier try on a question that has closed: the latest values missed it, and nobody else answered.
          // Nor is there anything to ask again when an answer that waited finds the question closed.
          else if (
            (theirs !== null && theirs.revision > revision && this.isOwn(theirs)) ||
            (waited && (current.activity ?? this.activity).phase === 'closed')
          ) {
            this.stopWaiting();
            this.set({ status: 'failed', failure: CLOSED_BEFORE_SENT });
          } else {
            this.stopWaiting();
            this.set({
              status: 'conflict',
              elsewhere: same && (theirs?.revision ?? 0) !== revision,
            });
          }
          return;
        }
        this.set({ mine: this.forward(outcome.answer) });
        this.delivered();
      },
      (error: unknown) => {
        if (!this.active || this.out !== token) return;
        this.out = null;
        // A re-read while the PUT was out found it on the server.
        if (this.holds(values)) this.delivered();
        // The call never reached the server, or its answer never reached the phone: it waits, and a read sends it.
        else if (!(error instanceof ApiError)) {
          this.since ??= revision;
          this.waited = waited;
          this.set({ status: 'queued' });
          if (this.status === 'live') this.readLater(retryWait(this.failures++));
        } else {
          this.stopWaiting();
          this.set({ status: 'failed', failure: failureOf(error) });
        }
      },
    );
  }

  // As in PollAnswerLive: joins the round's results group once this guest has an answer in an open afterAnswer round.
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
    this.publish();
  }

  private publish() {
    const next = this.view();
    if (!sameView(this.shown, next)) {
      this.shown = next;
      for (const listener of [...this.listeners]) listener();
    }
    this.askStanding();
  }
}
