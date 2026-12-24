import { ApiError } from '../../api/client';
import type { AudiencePolls, AudienceStatus } from '../../guest/useAudience';
import {
  getGuestQuestion,
  putQuestionAnswer,
  type GuestQuestionView,
  type QuestionAnswer,
  type QuestionTally,
} from '../../polls/guest/pollApi';
import type { PollFailure } from '../../polls/guest/pollErrorText';
import type { PollActivity, PollTally } from '../../polls/types';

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
  // From mount until the first read lands, and after a reconnect until the re-read lands.
  | 'loading'
  // The round is a draft: nobody has opened the question.
  | 'notOpen'
  // Open, and the draft can be changed and sent.
  | 'choosing'
  // A PUT is out.
  | 'sending'
  // Sent while offline or reconnecting: it goes when the connection is back, if the round is still open.
  | 'queued'
  // A 409 came back. The draft is kept and the card asks again: send() or clear().
  | 'conflict'
  // A refusal or a failed call, or an unsent answer whose question closed. `failure` says which.
  | 'failed'
  // The server holds the answer. edit() unlocks it.
  | 'sent'
  | 'closedSent'
  // Closed with a draft that was filled in, partly or wholly, and never sent.
  | 'closedPartDone'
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
  // The answer the server holds for this guest in the round.
  mine: QuestionAnswer | null;
  // The latest tally for the round. A tally with a null room never clears a room already held.
  tally: QuestionTally | null;
  // Set when state is 'failed', else null. Words it at render, so it follows a language change.
  failure: PollFailure | null;
};

type Held = {
  loading: boolean;
  // What last happened to a read or a send. The state the card shows is worked out from this and the activity.
  status: 'idle' | 'sending' | 'queued' | 'conflict' | 'failed';
  // Null until the guest changes something, so the empty draft follows the question the phone has now.
  draft: QuestionDraft | null;
  // The guest is filling in or changing an answer, so a held one doesn't lock the input.
  editing: boolean;
  // Send was tapped and the server doesn't hold that answer yet.
  unsent: boolean;
  mine: QuestionAnswer | null;
  tally: QuestionTally | null;
  joinedLate: boolean;
  failure: PollFailure | null;
};

const CLOSED_BEFORE_SENT: PollFailure = { kind: 'closedBeforeSent' };

const EMPTY_ROUND = {
  status: 'idle',
  draft: null,
  editing: false,
  unsent: false,
  mine: null,
  tally: null,
  joinedLate: false,
  failure: null,
} as const;

const sameValues = (a: QuestionDraft, b: QuestionDraft) =>
  a.length === b.length && a.every((v, i) => v === b[i]);

const sameView = (a: QuestionAnswerView, b: QuestionAnswerView) =>
  a.state === b.state &&
  a.ready === b.ready &&
  a.locked === b.locked &&
  a.mine === b.mine &&
  a.tally === b.tally &&
  a.failure === b.failure &&
  sameValues(a.draft, b.draft);

// The hub's own refusal, as opposed to the connection's failure.
const isHubException = (error: unknown) =>
  error instanceof Error && error.message.includes('HubException:');

function failureOf(error: unknown): PollFailure {
  return error instanceof ApiError ? { kind: 'refused', code: error.message } : { kind: 'network' };
}

// One guest's answer to one question card, kept outside React. It follows the poll's session (PollAnswerLive): the same
// reads, one PUT at a time, nothing crosses a round, a 409 asks again, an offline answer waits, and the same results
// group. What differs: the draft and the sent answer are two things, and values keep the order they were given.
//
// The card calls connect() once, follow() with each activity, status and rules, readIn() with the phone's language, and
// renders snapshot(), which changes only when subscribers are told.
export class QuestionAnswerSession {
  private held: Held = { loading: true, ...EMPTY_ROUND };
  private shown: QuestionAnswerView;
  private readonly listeners = new Set<() => void>();
  private active = false;
  private reads = 0;
  // The PUT out, by its token: a response with another token is from a forgotten PUT and is ignored.
  private out: number | null = null;
  private puts = 0;
  private watch: 'none' | 'pending' | 'watching' | 'refused' = 'none';
  private watches = 0;
  private language: string | null = null;

  constructor(
    readonly code: string,
    readonly polls: AudiencePolls,
    private activity: PollActivity,
    private status: AudienceStatus,
    private rules: QuestionInputRules,
  ) {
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
      this.out = null;
      this.forgetWatch();
    };
  };

  follow(activity: PollActivity, status: AudienceStatus, rules: QuestionInputRules) {
    const before = this.activity;
    const was = this.status;
    this.activity = activity;
    this.status = status;
    this.rules = rules;
    if (!this.active || (before === activity && was === status)) {
      this.publish();
      return;
    }
    const newRound = activity.round !== before.round;

    if (status !== 'live' || newRound) this.forgetWatch();
    if (newRound) {
      this.out = null;
      this.set(EMPTY_ROUND);
    } else this.publish();

    const back =
      status === 'live' &&
      was !== 'live' &&
      (was !== 'connecting' || this.held.status === 'queued');
    if (back) this.read(true);
    else if (
      newRound ||
      activity.phase !== before.phase ||
      activity.roomSeesCounts !== before.roomSeesCounts
    )
      this.read(false);
    void this.watchIfAnswered(true);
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
    if (mine !== null && sameValues(values, mine.values)) this.settled();
    else if (this.status !== 'live')
      this.set({ draft: values, editing: true, unsent: true, status: 'queued', failure: null });
    else this.put(values);
  };

  // Clear: drops an unsent draft, for the sent answer or an empty one.
  readonly clear = () => {
    const { state } = this.shown;
    if (state !== 'conflict' && state !== 'failed' && state !== 'queued') return;
    this.set({ draft: null, editing: false, unsent: false, status: 'idle', failure: null });
  };

  // Change my answer: unlocks the sent values as the draft.
  readonly edit = () => {
    const { mine } = this.held;
    if (this.shown.state === 'sent' && mine !== null)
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
      locked:
        activity.phase !== 'open' ||
        (state !== 'choosing' && state !== 'conflict' && state !== 'failed'),
      mine,
      tally,
      failure,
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
    if (held.loading) return 'loading';
    // A failed read, with nothing of the guest's waiting.
    if (status === 'failed' && !held.unsent) return 'failed';
    if (activity.phase === 'draft') return 'notOpen';
    if (activity.phase === 'closed') {
      if (this.waiting()) return 'failed';
      if (mine !== null) return 'closedSent';
      if (held.joinedLate) return 'joinedLate';
      return draft === null || sameValues(draft, this.rules.start())
        ? 'closedUntouched'
        : 'closedPartDone';
    }
    if (status !== 'idle') return status;
    return mine !== null && !held.editing ? 'sent' : 'choosing';
  }

  // The server holds what the guest sent: it locks.
  private settled() {
    this.set({ editing: false, unsent: false, status: 'idle', failure: null });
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

  private read(afterReconnect: boolean) {
    const read = ++this.reads;
    if (afterReconnect) this.set({ loading: true });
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

  // A failed read never hides a send in progress, a conflict or an answer the server is known to hold. An answer queued
  // while the connection is away keeps waiting. Once it is back, a queued answer can't go without the read, so it fails
  // and the guest can send it again.
  private readFailed(error: unknown) {
    const { status, mine, editing } = this.held;
    const waits = status === 'queued' && this.status !== 'live';
    if (waits || status === 'sending' || status === 'conflict' || (mine !== null && !editing))
      this.set({ loading: false });
    else this.set({ loading: false, status: 'failed', failure: failureOf(error) });
  }

  private landed(view: GuestQuestionView) {
    const same = (view.activity?.round ?? null) === this.activity.round;
    const before = this.held;
    const mine = same ? this.forward(view.mine) : before.mine;
    // A read that lands clears an earlier read's failure.
    const readAgain = before.status === 'failed' && !before.unsent;
    this.set({
      loading: false,
      mine,
      tally: same ? this.merged(view.tally) : before.tally,
      joinedLate: same && view.joinedLate,
      // An answer from elsewhere never takes away what is being filled in here.
      editing: before.editing || (before.mine === null && mine !== null && before.draft !== null),
      ...(readAgain ? { status: 'idle', failure: null } : {}),
    });
    void this.watchIfAnswered(true);

    const { status, unsent, draft } = this.held;
    if (status === 'sending') return;
    // The server has it already, such as when the response to a PUT was lost.
    if (unsent && mine !== null && draft !== null && sameValues(draft, mine.values)) this.settled();
    else if (status === 'queued' && this.status === 'live') {
      if (same && view.activity?.phase === 'open') this.put(draft as number[]);
      else this.set({ status: 'failed', failure: CLOSED_BEFORE_SENT });
    }
  }

  private put(values: number[]) {
    const round = this.activity.round!;
    const revision = this.held.mine?.revision ?? 0;
    const token = ++this.puts;
    this.out = token;
    this.set({ draft: values, editing: true, unsent: true, status: 'sending', failure: null });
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
            status: 'conflict',
          });
          return;
        }
        this.set({ mine: this.forward(outcome.answer) });
        this.settled();
        // An accepted answer is the moment a refused watch is tried again.
        if (this.watch === 'refused') this.watch = 'none';
        void this.watchIfAnswered(true);
      },
      (error: unknown) => {
        if (!this.active || this.out !== token) return;
        this.out = null;
        // The call never reached the server because the connection went: it waits for it to come back.
        if (!(error instanceof ApiError) && this.status !== 'live') this.set({ status: 'queued' });
        else this.set({ status: 'failed', failure: failureOf(error) });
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
    if (sameView(this.shown, next)) return;
    this.shown = next;
    for (const listener of [...this.listeners]) listener();
  }
}
