// One guest's quiz, kept outside React: the reads of their own part, the tap on the question, and their name.
//
// Reads (GET …/poll): at once on connect and when the page shows again; spread over 0 to 3 s when the answer is shown, on
// a board and at the last reveal (C10), and also on the start screen, on a waiting question, on the winners, for a new
// run, while the guest has no name after the start screen, and after a reconnect. A view of another place in the quiz
// (an earlier question, the run before) is dropped and read again. On a board and after the last reveal, a state pushed
// again for the same place reads too, at most once in AGAIN_GAP_MS.
//
// Taps: one locks at once and is kept until the server answers. A tap made offline, out when the connection dropped, or
// whose call never arrived, waits and is sent again: the server keeps the first answer that arrives, so a repeat changes
// nothing. Nothing crosses a round.
//
// Names: one out when the connection dropped is sent again. A name left in the box when the quiz starts is sent within
// 0 to 3 s, and read after, so a room doesn't save and read in the same instant.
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

// The least time between two reads asked for by a state pushed again.
export const AGAIN_GAP_MS = 5000;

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
  // Why the name in the box was not taken when the quiz started (the server's code), so the guest can be told.
  nameRefusal: string | null;
  // With name_taken: that name and the free one the server offered.
  nameTaken: { name: string; suggestion: string } | null;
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

// A name as the server keeps it (C8): trimmed, its spaces collapsed.
const tidy = (name: string) => name.trim().replace(/\s+/g, ' ');

// Where the quiz is. A read only speaks for the guest's standing at the place it was made.
function placeOf(activity: PollActivity & { quiz: QuizActivity }): string {
  const { run, stage, question, phase, revealed } = activity.quiz;
  // `number` tells one board from the next: a draft's is the number its round will get.
  // A corrected answer key counts everyone's points again (C6), so `correct` is part of the place.
  const { round, number, correct } = activity;
  return [run, stage, question, phase, round, number, correct, revealed >= 3].join('|');
}

// Where the guest's standing is on the card: a board, and the winners once all are shown.
const showsStanding = ({ stage, revealed }: QuizActivity) =>
  stage === 'board' || (stage === 'winners' && revealed >= 3);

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
  // The read a state pushed again waits for, the gap after one, and whether another push came during the gap.
  private cancelAgain: (() => void) | null = null;
  private cancelGap: (() => void) | null = null;
  private pushedInGap = false;
  // The answer PUT that counts, by number: a reply to another is from one forgotten or sent again.
  private out: number | null = null;
  private puts = 0;
  private failures = 0;
  private cancelRetry: (() => void) | null = null;
  // The name PUT that is out, and who waits for it.
  private naming: { name: string; done: (result: QuizNameResult) => void } | null = null;
  private nameSends = 0;
  private cancelTypedName: (() => void) | null = null;
  private nameRefusal: string | null = null;
  private nameTaken: QuizSessionView['nameTaken'] = null;
  // The name last read or saved, the names this phone sent, and the one the guest was renamed to unheard.
  private knownName: string | null = null;
  private readonly sentNames = new Set<string>();
  private renamedTo: string | null = null;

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
      this.dropAgain();
      this.cancelGap?.();
      this.cancelGap = null;
      this.dropRetry();
      this.dropTypedName();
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
    if (moved) {
      this.guestAt = null;
      // The new place reads for itself.
      this.dropAgain();
    }
    if (this.tap !== null && next.round !== this.tap.round) this.forgetTap();
    // A question about to open takes the card back from the name box; what was typed is kept.
    if (moved && (quiz.phase === 'ready' || quiz.phase === 'open')) this.editing = false;
    if (quiz.run !== before.quiz.run) {
      this.nameRefusal = null;
      this.nameTaken = null;
    }
    // A rename's notice lasts until the next question opens (C8).
    if (quiz.phase === 'open' && before.quiz.phase !== 'open') {
      this.renamedTo = null;
      if (this.guest?.renamed) this.guest = { ...this.guest, renamed: false };
    }
    this.publish();
    if (!this.active) return;

    // The quiz started while a name was in the box: it is taken as typed, if the server allows it.
    const started = before.quiz.stage === 'start' && quiz.stage !== 'start';
    if (started && this.guest?.name === null && this.nameDraft?.trim()) {
      this.dropRead();
      this.reads += 1;
      this.cancelTypedName = this.later(
        () => {
          this.cancelTypedName = null;
          void this.sendTypedName();
        },
        Math.floor(this.random() * SPREAD_MS),
      );
    }

    // An answer out when the connection drops may never come back: it waits, and goes again.
    if (!isOnline(status) && this.tap?.send === 'sending') {
      this.tap = { ...this.tap, send: 'offline' };
      this.publish();
    }

    const back = isOnline(status) && !isOnline(was);
    // A phone that wasn't known yet may be now that it has joined.
    const joined = status === 'live' && was !== 'live' && this.refused;
    if (back) {
      this.sendWaiting();
      if (this.naming !== null) this.sendName();
    }
    // The question closed on a tap the server may or may not hold: a read says which.
    const closing = moved && quiz.phase === 'closed' && before.quiz.phase !== 'closed';
    const doubted = closing && (this.tap?.send === 'offline' || this.tap?.unsure === true);
    // While a typed name waits, the read after its save is the read.
    if (this.cancelTypedName !== null) return;
    if ((moved && wantsRead(quiz, before.quiz, this.guest)) || doubted || back || joined) {
      this.misses = 0;
      this.readLater(Math.floor(this.random() * SPREAD_MS));
    } else if (!moved && next !== before && showsStanding(quiz)) {
      // C10's activity says nothing of a corrected answer key here, though it counts the standing again.
      this.readAgainForPush();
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

  // Saves the name. It resolves with the server's word, however many times the PUT had to be sent.
  readonly saveName = (name: string): Promise<QuizNameResult> => {
    this.dropTypedName();
    this.sentNames.add(tidy(name));
    return new Promise((resolve) => {
      const earlier = this.naming?.done;
      const done = (result: QuizNameResult) => {
        earlier?.(result);
        resolve(result);
      };
      this.naming = { name, done };
      this.sendName();
    });
  };

  private sendName() {
    const { name, done } = this.naming!;
    const send = ++this.nameSends;
    this.calls.saveName(this.code, name, this.language).then(
      (outcome) => {
        if (send !== this.nameSends) return;
        this.naming = null;
        if (outcome.type === 'taken') {
          done({ type: 'refused', code: 'name_taken', suggestion: outcome.suggestion });
          return;
        }
        this.saved(outcome.name);
        done({ type: 'saved' });
      },
      (error: unknown) => {
        if (send !== this.nameSends) return;
        this.naming = null;
        const code = error instanceof ApiError ? error.message : null;
        done({ type: 'refused', code, suggestion: null });
      },
    );
  }

  private saved(name: string) {
    this.editing = false;
    this.nameDraft = null;
    this.nameRefusal = null;
    this.nameTaken = null;
    this.knownName = name;
    this.renamedTo = null;
    if (this.guest !== null) this.guest = { ...this.guest, name, assigned: false, renamed: false };
    this.publish();
    // A read still out may be from before the name: only one made now counts.
    if (this.active) this.read();
  }

  private async sendTypedName() {
    const typed = this.nameDraft?.trim();
    const result = typed ? await this.saveName(typed) : null;
    // A save reads by itself. Otherwise the read brings the name the server assigns.
    if (result?.type === 'saved' || !this.active) return;
    if (result) {
      this.nameRefusal = result.code;
      this.nameTaken =
        result.suggestion === null ? null : { name: typed!, suggestion: result.suggestion };
    }
    this.publish();
    this.read();
  }

  private dropTypedName() {
    this.cancelTypedName?.();
    this.cancelTypedName = null;
  }

  // The guest's part as read, told of a rename this phone never heard: opening a question clears the server's `renamed`
  // (C8), so another name than the last one, which this phone didn't choose, is one.
  private heard(guest: QuizGuest): QuizGuest {
    const { name } = guest;
    if (name === null) return guest;
    if (this.knownName !== null && name !== this.knownName && !this.sentNames.has(name))
      this.renamedTo = name;
    this.knownName = name;
    return name === this.renamedTo ? { ...guest, renamed: true } : guest;
  }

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
      nameRefusal: this.nameRefusal,
      nameTaken: this.nameTaken,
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
    const early = this.status !== 'live';
    this.calls.read(this.code, this.language).then(
      (view) => {
        if (this.active && read === this.reads) this.landed(view);
      },
      (error: unknown) => {
        if (this.active && read === this.reads) this.readFailed(error, early);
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

  // What is on screen stays until the read lands: the place in the quiz hasn't changed.
  private readAgainForPush() {
    // A read that hasn't been sent yet covers this push.
    if (this.cancelRead !== null || this.cancelAgain !== null) return;
    if (this.cancelGap !== null) {
      this.pushedInGap = true;
      return;
    }
    this.cancelAgain = this.later(
      () => {
        this.cancelAgain = null;
        this.cancelGap = this.later(() => {
          this.cancelGap = null;
          if (!this.pushedInGap) return;
          this.pushedInGap = false;
          this.readAgainForPush();
        }, AGAIN_GAP_MS);
        this.read();
      },
      Math.floor(this.random() * SPREAD_MS),
    );
  }

  private dropAgain() {
    this.cancelAgain?.();
    this.cancelAgain = null;
    this.pushedInGap = false;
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

  private readFailed(error: unknown, early: boolean) {
    const code = error instanceof ApiError ? error.message : null;
    // Sent before the phone had joined, answered after: it says nothing about now.
    if (early && code === NO_SESSION && this.status === 'live') {
      this.readLater(Math.floor(this.random() * SPREAD_MS));
      return;
    }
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
    // The read has spoken for a tap the phone wasn't sure of.
    if (this.tap?.unsure) this.tap = { ...this.tap, unsure: false };
    this.guest = this.heard(view.quiz);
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
    const tap: QuizTap = { ...this.tap!, send: 'sending', unsure: false };
    const { round, pick } = tap;
    this.tap = tap;
    this.publish();
    this.dropRetry();
    const token = ++this.puts;
    this.out = token;
    this.calls.answer(this.code, { round, picks: [pick], revision: 0 }, this.language).then(
      (outcome) => {
        if (!this.active || this.out !== token) return;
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
        if (!this.active || this.out !== token) return;
        this.out = null;
        if (error instanceof ApiError) {
          const unsure = error.status >= 500;
          this.tap = { ...tap, send: 'failed', unsure };
          this.tapRefusal = error.message;
          if (unsure && this.activity.quiz.phase === 'closed')
            this.readLater(Math.floor(this.random() * SPREAD_MS));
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
