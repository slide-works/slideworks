// One guest's quiz, kept outside React: the reads of their own part, the tap on the question, and their name.
//
// Reads (GET …/poll): at once on connect and when the page shows again; spread over 0 to 3 s when the answer is shown, on
// a board and at the last reveal (C10), and also on the start screen, on a waiting question, on the winners, for a new
// run, while the guest has no name after the start screen, and after a reconnect. A view of another place in the quiz
// (an earlier question, the run before) is dropped and read again.
//
// Taps: one locks at once and is kept until the server answers. A tap made offline, or whose call never arrived, waits
// and is sent again: the server keeps the first answer that arrives, so a repeat changes nothing. Nothing crosses a
// round.
import { ApiError } from '../../api/client';
import { NO_SESSION, TOO_MANY_ATTEMPTS } from '../../guest/guestView';
import { SLOW_JITTER_MS, THROTTLED_RETRY_MS, type AudienceStatus } from '../../guest/useAudience';
import { getGuestPoll, putPollAnswer } from '../../polls/guest/pollApi';
import { retryWait } from '../../polls/guest/retryWaits';
import type { GuestPollView, PollActivity } from '../../polls/types';
import { getQuizSuggestion, putQuizName } from '../api';
import type { QuizActivity, QuizGuest } from '../types';
import type { QuizTap } from './quizState';

// C10: a room hears at once, so its phones read over this long.
export const SPREAD_MS = 3000;

// The waits before reading again after a read that didn't do its job. The last one repeats.
const REREAD_WAITS_MS = [1000, 2000, 5000, 10000, 30000];

const NO_GUEST = 'no_guest';

export type QuizSessionView = {
  // The activity the rest was worked out from; its `quiz` is always there.
  activity: PollActivity & { quiz: QuizActivity };
  // The guest's own part as last read, or null before the first read. Trust its name fields only.
  guest: QuizGuest | null;
  // The same, but only when it was read at this place in the quiz: points and place are never an earlier one's.
  standing: QuizGuest | null;
  // The tap on the round on screen.
  tap: QuizTap | null;
  online: boolean;
  // The guest asked to change their name.
  editing: boolean;
  // What is in the name box, or null while nothing has been typed or filled in.
  nameDraft: string | null;
  // Why the tap in 'failed' was refused (the server's code), or null when it never got an answer.
  tapRefusal: string | null;
  // no_session or no_guest from a read: the card can't know who this guest is.
  readRefusal: string | null;
};

// `code` is the server's error for a refusal, or null when the phone couldn't reach it. `suggestion` is a free name,
// only for name_taken.
export type QuizNameResult =
  { type: 'saved' } | { type: 'refused'; code: string | null; suggestion: string | null };

export type QuizCalls = {
  read: typeof getGuestPoll;
  answer: typeof putPollAnswer;
  saveName: typeof putQuizName;
  suggest: typeof getQuizSuggestion;
};

const CALLS: QuizCalls = {
  read: getGuestPoll,
  answer: putPollAnswer,
  saveName: putQuizName,
  suggest: getQuizSuggestion,
};

// Runs something after a wait, and returns what cancels it.
export type Later = (run: () => void, ms: number) => () => void;

const afterTimeout: Later = (run, ms) => {
  const timer = setTimeout(run, ms);
  return () => clearTimeout(timer);
};

const isOnline = (status: AudienceStatus) => status === 'live' || status === 'connecting';

function withQuiz(activity: PollActivity): PollActivity & { quiz: QuizActivity } {
  if (activity.quiz === undefined) throw new Error('C10: a quiz activity has its quiz part');
  return activity as PollActivity & { quiz: QuizActivity };
}

// Where the quiz is. A read only speaks for the guest's standing at the place it was made.
function placeOf(activity: PollActivity & { quiz: QuizActivity }): string {
  const { run, stage, question, phase, revealed } = activity.quiz;
  // `number` tells one board from the next: a draft's is the number its round will get.
  return [run, stage, question, phase, activity.round, activity.number, revealed >= 3].join('|');
}

// Whether the room's new place asks for a read, for a guest with this part.
function wantsRead(quiz: QuizActivity, before: QuizActivity, guest: QuizGuest | null): boolean {
  if (guest === null || quiz.run !== before.run) return true;
  if (quiz.stage !== 'question') return true;
  return quiz.phase === 'shown' || quiz.phase === 'waiting' || guest.name === null;
}

export class QuizSession {
  private activity: PollActivity & { quiz: QuizActivity };
  private guest: QuizGuest | null = null;
  private guestAt: string | null = null;
  private tap: QuizTap | null = null;
  private tapRefusal: string | null = null;
  private editing = false;
  private nameDraft: string | null = null;
  private readRefusal: string | null = null;
  private shown: QuizSessionView;
  private readonly listeners = new Set<() => void>();
  private active = false;
  private language: string | null = null;
  private reads = 0;
  private misses = 0;
  // A read is wanted and none has landed for it yet.
  private owed = false;
  // The last read was refused because the server doesn't know this talk or this guest.
  private refused = false;
  private cancelRead: (() => void) | null = null;
  // The round of the PUT that is out: a reply for another is from a forgotten one.
  private out: string | null = null;
  private failures = 0;
  private cancelRetry: (() => void) | null = null;

  constructor(
    readonly code: string,
    activity: PollActivity,
    private status: AudienceStatus,
    private readonly later: Later = afterTimeout,
    // From 0 up to 1, for the wait that spreads a room's reads out.
    private readonly random: () => number = () => Math.random(),
    private readonly calls: QuizCalls = CALLS,
  ) {
    this.activity = withQuiz(activity);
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

  // Reads, and listens for the page showing again. Returns what undoes it.
  readonly connect = () => {
    this.active = true;
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      this.read();
      this.sendWaiting();
    };
    document.addEventListener('visibilitychange', onVisible);
    this.read();
    return () => {
      this.active = false;
      document.removeEventListener('visibilitychange', onVisible);
      this.reads += 1;
      this.dropRead();
      this.dropRetry();
      this.out = null;
    };
  };

  follow(activity: PollActivity, status: AudienceStatus) {
    const next = withQuiz(activity);
    const before = this.activity;
    const was = this.status;
    this.activity = next;
    this.status = status;
    const { quiz } = next;
    const moved = placeOf(next) !== placeOf(before);

    // What was read for the last place says nothing about the points and places of this one.
    if (moved) this.guestAt = null;
    if (this.tap !== null && next.round !== this.tap.round) this.forgetTap();
    // A question about to open takes the card back from the name box; what was typed is kept.
    if (moved && (quiz.phase === 'ready' || quiz.phase === 'open')) this.editing = false;
    // A rename's notice lasts until the next question opens (C8).
    if (quiz.phase === 'open' && before.quiz.phase !== 'open' && this.guest?.renamed)
      this.guest = { ...this.guest, renamed: false };
    this.publish();
    if (!this.active) return;

    // The quiz started while a name was in the box: it is taken as typed, if the server allows it.
    if (before.quiz.stage === 'start' && quiz.stage !== 'start' && this.guest?.name === null) {
      const typed = this.nameDraft?.trim();
      if (typed) void this.saveName(typed);
    }

    const back = isOnline(status) && !isOnline(was);
    // A phone that wasn't known yet may be now that it has joined.
    const joined = status === 'live' && was !== 'live' && this.refused;
    if (back) this.sendWaiting();
    if ((moved && wantsRead(quiz, before.quiz, this.guest)) || back || joined) {
      this.misses = 0;
      this.readLater(Math.floor(this.random() * SPREAD_MS));
    }
  }

  // A tap on an answer (0-based). Only the first counts; after one that failed, the guest may tap again.
  readonly choose = (pick: number) => {
    const { quiz, round } = this.activity;
    if (quiz.phase !== 'open' || round === null) return;
    if (this.tap !== null && this.tap.send !== 'failed') return;
    this.tap = {
      round,
      pick,
      send: isOnline(this.status) ? 'sending' : 'offline',
      elapsedMs: null,
    };
    this.tapRefusal = null;
    this.failures = 0;
    this.publish();
    if (this.tap.send === 'sending') this.put();
  };

  readonly changeName = () => {
    this.editing = true;
    this.publish();
  };

  readonly keepName = () => {
    this.editing = false;
    this.nameDraft = null;
    this.publish();
  };

  readonly typeName = (draft: string) => {
    this.nameDraft = draft;
    this.publish();
  };

  readonly suggestName = () => this.calls.suggest(this.code, this.language);

  readonly saveName = async (name: string): Promise<QuizNameResult> => {
    try {
      const outcome = await this.calls.saveName(this.code, name, this.language);
      if (outcome.type === 'taken')
        return { type: 'refused', code: 'name_taken', suggestion: outcome.suggestion };
      this.editing = false;
      this.nameDraft = null;
      if (this.guest !== null)
        this.guest = { ...this.guest, name: outcome.name, assigned: false, renamed: false };
      this.publish();
      // A read still out may be from before the name: only one made now counts.
      if (this.active) this.read();
      return { type: 'saved' };
    } catch (error) {
      const code = error instanceof ApiError ? error.message : null;
      return { type: 'refused', code, suggestion: null };
    }
  };

  private view(): QuizSessionView {
    const { activity, guest } = this;
    return {
      activity,
      guest,
      standing: this.guestAt === placeOf(activity) ? guest : null,
      tap: this.tap,
      online: isOnline(this.status),
      editing: this.editing,
      nameDraft: this.nameDraft,
      tapRefusal: this.tapRefusal,
      readRefusal: this.readRefusal,
    };
  }

  private publish() {
    const next = this.view();
    const keys = Object.keys(next) as (keyof QuizSessionView)[];
    if (keys.every((key) => next[key] === this.shown[key])) return;
    this.shown = next;
    for (const listener of [...this.listeners]) listener();
  }

  private read() {
    this.dropRead();
    this.owed = true;
    this.refused = false;
    const read = ++this.reads;
    this.calls.read(this.code, this.language).then(
      (view) => {
        if (this.active && read === this.reads) this.landed(view);
      },
      (error: unknown) => {
        if (this.active && read === this.reads) this.readFailed(error);
      },
    );
  }

  private readLater(ms: number) {
    this.dropRead();
    this.owed = true;
    // A read still out is about where the quiz was.
    this.reads += 1;
    this.cancelRead = this.later(() => {
      this.cancelRead = null;
      this.read();
    }, ms);
  }

  private dropRead() {
    this.cancelRead?.();
    this.cancelRead = null;
  }

  private readAgain(code: string | null) {
    const step = REREAD_WAITS_MS[Math.min(this.misses, REREAD_WAITS_MS.length - 1)]!;
    this.misses += 1;
    this.readLater(
      code === TOO_MANY_ATTEMPTS
        ? THROTTLED_RETRY_MS + Math.floor(this.random() * SLOW_JITTER_MS)
        : Math.floor(step * (0.5 + this.random())),
    );
  }

  private readFailed(error: unknown) {
    const code = error instanceof ApiError ? error.message : null;
    // The server counts each no_session against everyone on the network: only a reconnect or a new place reads again.
    if (code === NO_SESSION || code === NO_GUEST) {
      this.refused = true;
      // Before the phone has joined, no_session only means "not joined yet".
      if (code === NO_GUEST || this.status === 'live') this.readRefusal = code;
      this.publish();
      return;
    }
    // While the connection is away, its return brings a read.
    if (this.owed && isOnline(this.status)) this.readAgain(code);
  }

  private landed(view: GuestPollView) {
    this.readRefusal = null;
    // The server's answer counts whatever else the view says, as long as it is of this round.
    const round = this.activity.round;
    const answer = view.quiz?.answer;
    if (answer && round !== null && view.activity?.round === round) this.answered(round, answer);

    const there = view.activity?.quiz;
    const here = placeOf(this.activity);
    if (view.quiz === undefined || !there || placeOf(withQuiz(view.activity!)) !== here) {
      // The phone or the server is a moment behind the other.
      this.publish();
      this.readAgain(null);
      return;
    }
    this.owed = false;
    this.misses = 0;
    this.guest = view.quiz;
    this.guestAt = here;
    this.publish();
  }

  // The server holds this answer for the round: it is the one that counts.
  private answered(round: string, { pick, elapsedMs }: { pick: number; elapsedMs: number }) {
    this.dropRetry();
    this.out = null;
    this.tap = { round, pick, send: 'sent', elapsedMs };
  }

  private forgetTap() {
    this.dropRetry();
    this.out = null;
    this.tap = null;
    this.tapRefusal = null;
  }

  private dropRetry() {
    this.cancelRetry?.();
    this.cancelRetry = null;
  }

  private sendWaiting() {
    if (this.tap?.send === 'offline' && isOnline(this.status)) this.put();
  }

  private put() {
    // While it says 'sending', nothing sends it a second time.
    const tap: QuizTap = { ...this.tap!, send: 'sending' };
    const { round, pick } = tap;
    this.tap = tap;
    this.publish();
    this.dropRetry();
    this.out = round;
    this.calls.answer(this.code, { round, picks: [pick], revision: 0 }, this.language).then(
      (outcome) => {
        if (!this.active || this.out !== round) return;
        this.out = null;
        if (outcome.type === 'accepted') {
          const { picks, elapsedMs } = outcome.answer;
          this.answered(round, { pick: picks[0]!, elapsedMs: elapsedMs! });
          // The server names a guest who answers without one.
          if (this.guest?.name === null) this.read();
        } else {
          const theirs =
            outcome.current.activity?.round === round ? outcome.current.quiz?.answer : null;
          if (theirs) this.answered(round, theirs);
          else this.tap = { ...tap, send: outcome.late ? 'late' : 'failed' };
        }
        this.publish();
      },
      (error: unknown) => {
        if (!this.active || this.out !== round) return;
        this.out = null;
        if (error instanceof ApiError) {
          this.tap = { ...tap, send: 'failed' };
          this.tapRefusal = error.message;
        } else {
          // The call never reached the server, or its answer never reached the phone.
          this.tap = { ...tap, send: 'offline' };
          if (isOnline(this.status))
            this.cancelRetry = this.later(() => {
              this.cancelRetry = null;
              this.sendWaiting();
            }, retryWait(this.failures++));
        }
        this.publish();
      },
    );
  }
}
