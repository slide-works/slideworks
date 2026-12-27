import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/client';
import type { AudienceStatus } from '../../guest/useAudience';
import type { AnswerOutcome } from '../../polls/guest/pollApi';
import type { GuestPollView } from '../../polls/types';
import { quizAnswer, quizGuestView, type QuizSample } from '../../test-support/fixtures/quizStates';
import { AGAIN_GAP_MS, QuizSession, SPREAD_MS, type QuizCalls } from './quizSession';

const CODE = '482913';

function pending<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}
const activity = (sample: QuizSample) => quizGuestView(sample).activity!;

// Each call is kept until the test answers it, and each wait until the test runs it.
function harness(sample: QuizSample, status: AudienceStatus = 'live', random = 0.5) {
  const reads: ReturnType<typeof pending<GuestPollView>>[] = [];
  const answers: ReturnType<typeof pending<AnswerOutcome>>[] = [];
  const waits: { run: () => void; ms: number; off: boolean }[] = [];
  const calls = {
    read: vi.fn(() => {
      reads.push(pending());
      return reads.at(-1)!.promise;
    }),
    answer: vi.fn(() => {
      answers.push(pending());
      return answers.at(-1)!.promise;
    }),
    saveName: vi.fn(async (_code: string, name: string) => ({ type: 'accepted' as const, name })),
    suggest: vi.fn(async () => 'Calm Badger'),
  } satisfies QuizCalls;
  const session = new QuizSession(
    CODE,
    activity(sample),
    status,
    (run, ms) => {
      const wait = { run, ms, off: false };
      waits.push(wait);
      return () => (wait.off = true);
    },
    () => random,
    calls,
  );
  const disconnect = session.connect();
  const settle = () => new Promise((done) => setTimeout(done, 0));
  return {
    session,
    calls,
    answers,
    disconnect,
    settle,
    view: () => session.snapshot(),
    waiting: () => waits.filter((wait) => !wait.off),
    async runWaits() {
      for (const wait of waits.filter((w) => !w.off)) {
        wait.off = true;
        wait.run();
      }
      await settle();
    },
    async landRead(view: GuestPollView, at = reads.length - 1) {
      reads[at]!.resolve(view);
      await settle();
    },
    async failRead(error: unknown) {
      reads.at(-1)!.reject(error);
      await settle();
    },
    async answered(outcome: AnswerOutcome) {
      answers.at(-1)!.resolve(outcome);
      await settle();
    },
    async unanswered(error: unknown) {
      answers.at(-1)!.reject(error);
      await settle();
    },
  };
}

const accepted = (pick: number): AnswerOutcome => ({
  type: 'accepted',
  answer: { picks: [pick], revision: 1, elapsedMs: 3000 },
});

beforeEach(() => {
  vi.stubGlobal('document', {
    visibilityState: 'visible',
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  });
});

describe('QuizSession', () => {
  it('keeps the first answer', async () => {
    const quiz = harness('open');
    quiz.session.choose(2);
    quiz.session.choose(3);
    expect(quiz.calls.answer).toHaveBeenCalledTimes(1);
    expect(quiz.calls.answer).toHaveBeenCalledWith(
      CODE,
      { round: quizAnswer().request.round, picks: [2], revision: 0 },
      null,
    );
    expect(quiz.view().tap).toMatchObject({ pick: 2, send: 'sending' });

    // The server holds another from this guest's other tab: that one counts.
    await quiz.answered(accepted(1));
    quiz.session.choose(3);

    expect(quiz.view().tap).toMatchObject({ pick: 1, send: 'sent', elapsedMs: 3000 });
    expect(quiz.calls.answer).toHaveBeenCalledTimes(1);
  });

  it('shows the stored answer after a reload', async () => {
    const quiz = harness('openSent');
    await quiz.landRead(quizGuestView('openSent'));
    expect(quiz.view().tap).toMatchObject({ pick: 1, send: 'sent', elapsedMs: 3000 });
    quiz.session.choose(0);
    expect(quiz.calls.answer).not.toHaveBeenCalled();
  });

  it('sends a waiting tap once', async () => {
    const quiz = harness('open', 'reconnecting');
    quiz.session.choose(1);
    expect(quiz.view().tap).toMatchObject({ pick: 1, send: 'offline' });
    expect(quiz.calls.answer).not.toHaveBeenCalled();

    quiz.session.follow(activity('open'), 'live');
    expect(quiz.view().tap?.send).toBe('sending');
    quiz.session.follow(activity('open'), 'live');
    await quiz.runWaits();
    expect(quiz.calls.answer).toHaveBeenCalledTimes(1);

    await quiz.answered(accepted(1));
    quiz.session.follow(activity('open'), 'reconnecting');
    quiz.session.follow(activity('open'), 'live');
    expect(quiz.calls.answer).toHaveBeenCalledTimes(1);
  });

  it('sends again a tap whose call never arrived', async () => {
    const quiz = harness('open');
    quiz.session.choose(1);
    await quiz.unanswered(new TypeError('Failed to fetch'));
    expect(quiz.view().tap?.send).toBe('offline');
    await quiz.runWaits();
    expect(quiz.calls.answer).toHaveBeenCalledTimes(2);
  });

  it('sends a tap made offline to a question that closed meanwhile, and says it was late', async () => {
    const quiz = harness('open', 'reconnecting');
    quiz.session.choose(1);
    quiz.session.follow(activity('closedNotAnswered'), 'live');
    await quiz.answered({
      type: 'stale',
      current: quizAnswer().late.current,
      late: true,
    });
    expect(quiz.view().tap?.send).toBe('late');
  });

  it('undoes a tap the server refused, and takes another', async () => {
    const quiz = harness('open');
    quiz.session.choose(1);
    await quiz.unanswered(new ApiError('too_many_answers', 429));
    expect(quiz.view()).toMatchObject({ tap: { send: 'failed' }, tapRefusal: 'too_many_answers' });
    quiz.session.choose(2);
    expect(quiz.view().tap).toMatchObject({ pick: 2, send: 'sending' });
  });

  it('forgets the tap with its round', async () => {
    const quiz = harness('open');
    quiz.session.choose(1);
    quiz.session.follow(activity('openRenamed'), 'live');
    await quiz.answered(accepted(1));
    expect(quiz.view().tap).toBeNull();
  });

  it('ignores a view of an earlier question', async () => {
    const quiz = harness('closedAnswered');
    await quiz.landRead(quizGuestView('closedAnswered'));
    const first = quiz.view().guest;
    quiz.session.follow(activity('waitingAssigned'), 'live');
    await quiz.runWaits();

    // The read on its way was made before the server moved on: question 1's part.
    await quiz.landRead(quizGuestView('shownRight'));

    expect(quiz.view().guest).toBe(first);
    expect(quiz.view().standing).toBeNull();
    expect(quiz.view().tap).toBeNull();
    // It reads again until the view is of this question.
    await quiz.runWaits();
    await quiz.landRead(quizGuestView('waitingAssigned'));
    expect(quiz.view().standing).toMatchObject({ name: 'Swift Heron' });
    expect(quiz.waiting()).toHaveLength(0);
  });

  it('ignores a view of the run before', async () => {
    const quiz = harness('startNamed');
    const old = quizGuestView('startNamed');
    const stale = {
      ...old,
      activity: { ...old.activity!, quiz: { ...old.activity!.quiz!, run: 'the-run-before' } },
    };
    await quiz.landRead(stale);
    expect(quiz.view().guest).toBeNull();
  });

  it('keeps its first read when the connection comes up after it', async () => {
    const quiz = harness('startNamed', 'connecting');
    quiz.session.follow(activity('startNamed'), 'live');
    expect(quiz.waiting()).toHaveLength(0);
    await quiz.landRead(quizGuestView('startNamed'));
    expect(quiz.view().standing).toMatchObject({ name: 'Ploy' });
  });

  it('reads again after joining when the first read was too early', async () => {
    const quiz = harness('startNamed', 'connecting');
    await quiz.failRead(new ApiError('no_session', 404));
    expect(quiz.view().readRefusal).toBeNull();
    expect(quiz.waiting()).toHaveLength(0);
    quiz.session.follow(activity('startNamed'), 'live');
    await quiz.runWaits();
    expect(quiz.calls.read).toHaveBeenCalledTimes(2);
  });

  it('spreads its reads', async () => {
    const quiz = harness('closedAnswered', 'live', 0.9);
    // The first read goes at once.
    expect(quiz.calls.read).toHaveBeenCalledTimes(1);
    await quiz.landRead(quizGuestView('closedAnswered'));

    quiz.session.follow(activity('shownRight'), 'live');
    expect(quiz.calls.read).toHaveBeenCalledTimes(1);
    expect(quiz.waiting().map((wait) => wait.ms)).toEqual([0.9 * SPREAD_MS]);
    // Points and place are never the last state's while the read is out.
    expect(quiz.view().standing).toBeNull();

    await quiz.runWaits();
    expect(quiz.calls.read).toHaveBeenCalledTimes(2);
    await quiz.landRead(quizGuestView('shownRight'));
    expect(quiz.view().standing).toMatchObject({ points: 850, place: 3 });
  });

  it('does not read when a question opens for a guest with a name', async () => {
    const quiz = harness('ready');
    await quiz.landRead(quizGuestView('ready'));
    quiz.session.follow(activity('open'), 'live');
    expect(quiz.waiting()).toHaveLength(0);
    expect(quiz.calls.read).toHaveBeenCalledTimes(1);
  });

  it('takes the name in the box when the quiz starts while someone types', async () => {
    const quiz = harness('startNoName');
    await quiz.landRead(quizGuestView('startNoName'));
    quiz.session.typeName(' Noor ');
    quiz.session.follow(activity('ready'), 'live');
    await quiz.runWaits();
    expect(quiz.calls.saveName).toHaveBeenCalledWith(CODE, 'Noor', null);
    expect(quiz.view().guest?.name).toBe('Noor');
  });

  it('reads again when a read sent before joining is refused after it', async () => {
    const quiz = harness('startNamed', 'connecting');
    quiz.session.follow(activity('startNamed'), 'live');
    await quiz.failRead(new ApiError('no_session', 404));
    expect(quiz.view().readRefusal).toBeNull();
    await quiz.runWaits();
    expect(quiz.calls.read).toHaveBeenCalledTimes(2);
  });

  it('sends an answer again that hangs over a reconnect, and shows the wait meanwhile', async () => {
    const quiz = harness('open');
    quiz.session.choose(1);
    quiz.session.follow(activity('open'), 'reconnecting');
    expect(quiz.view().tap?.send).toBe('offline');
    quiz.session.follow(activity('open'), 'live');
    expect(quiz.calls.answer).toHaveBeenCalledTimes(2);
    // The one that hung fails late, and says nothing.
    quiz.answers[0]!.reject(new TypeError('Failed to fetch'));
    await quiz.settle();
    expect(quiz.view().tap?.send).toBe('sending');
    await quiz.answered(accepted(1));
    expect(quiz.view().tap?.send).toBe('sent');
  });

  it.each([502, 503])('reads when a question closes on a tap that got a %i', async (status) => {
    const quiz = harness('open');
    await quiz.landRead(quizGuestView('open'));
    quiz.session.choose(1);
    await quiz.unanswered(new ApiError('Request failed', status));
    quiz.session.follow(activity('closedAnswered'), 'live');
    expect(quiz.view().tap).toMatchObject({ send: 'failed', unsure: true });
    expect(quiz.waiting()).toHaveLength(1);
    await quiz.runWaits();
    await quiz.landRead(quizGuestView('closedAnswered'));
    expect(quiz.view().tap).toMatchObject({ send: 'sent', pick: 1 });
  });

  it('reads when the failure arrives after the question closed', async () => {
    const quiz = harness('open');
    await quiz.landRead(quizGuestView('open'));
    quiz.session.choose(1);
    quiz.session.follow(activity('closedNotAnswered'), 'live');
    expect(quiz.waiting()).toHaveLength(0);
    await quiz.unanswered(new ApiError('Request failed', 502));
    await quiz.runWaits();
    await quiz.landRead(quizGuestView('closedNotAnswered'));
    expect(quiz.view().tap).toMatchObject({ send: 'failed', unsure: false });
  });

  it('reads when a question closes on a tap still waiting for a response', async () => {
    const quiz = harness('open');
    await quiz.landRead(quizGuestView('open'));
    quiz.session.choose(1);
    await quiz.unanswered(new TypeError('Failed to fetch'));
    quiz.session.follow(activity('closedAnswered'), 'live');
    await quiz.runWaits();
    expect(quiz.calls.read).toHaveBeenCalledTimes(2);
  });

  it('saves the typed name inside the spread wait, then reads', async () => {
    const quiz = harness('startNoName', 'live', 0.5);
    await quiz.landRead(quizGuestView('startNoName'));
    quiz.session.typeName('Noor');
    quiz.session.follow(activity('ready'), 'live');
    quiz.session.follow(activity('open'), 'live');
    await quiz.settle();
    // Nothing goes out in the instant the whole room hears the quiz has started.
    expect(quiz.calls.saveName).not.toHaveBeenCalled();
    expect(quiz.calls.read).toHaveBeenCalledTimes(1);
    expect(quiz.waiting().map((wait) => wait.ms)).toEqual([0.5 * SPREAD_MS]);

    await quiz.runWaits();
    expect(quiz.calls.saveName).toHaveBeenCalledTimes(1);
    expect(quiz.calls.read).toHaveBeenCalledTimes(2);
  });

  it('keeps why the typed name was refused', async () => {
    const quiz = harness('startNoName');
    quiz.calls.saveName.mockRejectedValueOnce(new ApiError('name_refused', 400));
    await quiz.landRead(quizGuestView('startNoName'));
    quiz.session.typeName('Noor');
    quiz.session.follow(activity('ready'), 'live');
    await quiz.runWaits();
    expect(quiz.view().nameRefusal).toBe('name_refused');
    expect(quiz.calls.read).toHaveBeenCalledTimes(2);
  });

  it('sends a name again that hangs over a reconnect', async () => {
    const quiz = harness('startNoName');
    quiz.calls.saveName.mockReturnValueOnce(new Promise(() => undefined));
    const saved = quiz.session.saveName('Noor');
    quiz.session.follow(activity('startNoName'), 'reconnecting');
    expect(quiz.view().online).toBe(false);
    quiz.session.follow(activity('startNoName'), 'live');
    await expect(saved).resolves.toEqual({ type: 'saved' });
    expect(quiz.calls.saveName).toHaveBeenCalledTimes(2);
  });

  it('keeps a half-typed name through a language change, and saves it in the new one', async () => {
    const quiz = harness('startNoName');
    await quiz.landRead(quizGuestView('startNoName'));
    quiz.session.typeName('No');
    quiz.session.readIn('de');
    const german = activity('startNoName');
    quiz.session.follow({ ...german, question: 'Frage' }, 'live');
    expect(quiz.view().nameDraft).toBe('No');
    await quiz.session.saveName('Noor');
    expect(quiz.calls.saveName).toHaveBeenCalledWith(CODE, 'Noor', 'de');
  });

  it.each([
    ['a waiting question', 'startNamed', 'waiting'],
    ['the winners', 'shownLast', 'winnersRevealingNone'],
  ] as const)('reads, spread, on %s', async (_, from, to) => {
    const quiz = harness(from);
    await quiz.landRead(quizGuestView(from));
    quiz.session.follow(activity(to), 'live');
    expect(quiz.waiting().map((wait) => wait.ms)).toEqual([0.5 * SPREAD_MS]);
  });

  it('reads, spread, for a new run', async () => {
    const quiz = harness('open');
    await quiz.landRead(quizGuestView('open'));
    const open = activity('open');
    quiz.session.follow({ ...open, quiz: { ...open.quiz!, run: 'the-next-run' } }, 'live');
    expect(quiz.waiting().map((wait) => wait.ms)).toEqual([0.5 * SPREAD_MS]);
  });

  it('reads, spread, after a reconnect', async () => {
    const quiz = harness('open');
    await quiz.landRead(quizGuestView('open'));
    quiz.session.follow(activity('open'), 'reconnecting');
    quiz.session.follow(activity('open'), 'live');
    expect(quiz.waiting().map((wait) => wait.ms)).toEqual([0.5 * SPREAD_MS]);
  });

  it('clears the old points and reads again when the answer key is corrected', async () => {
    const quiz = harness('shownRight');
    await quiz.landRead(quizGuestView('shownRight'));
    expect(quiz.view().standing).toMatchObject({ points: 850 });
    quiz.session.follow({ ...activity('shownRight'), correct: 3 }, 'live');
    expect(quiz.view().standing).toBeNull();
    expect(quiz.waiting().map((wait) => wait.ms)).toEqual([0.5 * SPREAD_MS]);
  });

  it('tells of a rename it never heard, until the next question opens', async () => {
    const quiz = harness('startNamed');
    await quiz.landRead(quizGuestView('startNamed'));
    // Renamed on the start screen; the question opened, which cleared the server's flag, before the phone read again.
    quiz.session.follow(activity('open'), 'live');
    quiz.session.follow(activity('shownRight'), 'live');
    await quiz.runWaits();
    const view = quizGuestView('shownRight');
    await quiz.landRead({ ...view, quiz: { ...view.quiz!, name: 'Calm Badger' } });
    expect(quiz.view().guest).toMatchObject({ name: 'Calm Badger', renamed: true });
    quiz.session.follow(activity('openAssignedLate'), 'live');
    expect(quiz.view().guest).toMatchObject({ name: 'Calm Badger', renamed: false });
  });

  it('does not call a name this phone chose a rename', async () => {
    const quiz = harness('startNamed');
    await quiz.landRead(quizGuestView('startNamed'));
    await quiz.session.saveName('  Noor  ');
    const view = quizGuestView('startNamed');
    await quiz.landRead({ ...view, quiz: { ...view.quiz!, name: 'Noor' } });
    expect(quiz.view().guest).toMatchObject({ name: 'Noor', renamed: false });
  });

  // A board's or the final result's state pushed again, as after a corrected answer key: a new record, the same place.
  it.each(['boardUp', 'winnersDone'] as const)(
    'reads again for %s pushed again, keeping the standing until the read lands',
    async (sample) => {
      const quiz = harness(sample);
      await quiz.landRead(quizGuestView(sample));
      const before = quiz.view().standing;
      expect(before).not.toBeNull();

      quiz.session.follow(activity(sample), 'live');

      expect(quiz.view().standing).toBe(before);
      expect(quiz.waiting().map((wait) => wait.ms)).toEqual([SPREAD_MS / 2]);
      await quiz.runWaits();
      expect(quiz.calls.read).toHaveBeenCalledTimes(2);
      expect(quiz.view().standing).toBe(before);

      const view = quizGuestView(sample);
      await quiz.landRead({ ...view, quiz: { ...view.quiz!, place: 5 } });

      expect(quiz.view().standing?.place).toBe(5);
    },
  );

  it('reads once more for several pushes within the gap', async () => {
    const quiz = harness('boardUp');
    await quiz.landRead(quizGuestView('boardUp'));
    const push = () => quiz.session.follow(activity('boardUp'), 'live');
    const run = async (ms: number) => {
      const wait = quiz.waiting().find((waiting) => waiting.ms === ms)!;
      wait.off = true;
      wait.run();
      await quiz.settle();
    };

    push();
    push();
    await run(SPREAD_MS / 2);
    expect(quiz.calls.read).toHaveBeenCalledTimes(2);

    push();
    push();
    push();
    // Nothing is due before the gap has passed.
    expect(quiz.waiting().map((wait) => wait.ms)).toEqual([AGAIN_GAP_MS]);

    await run(AGAIN_GAP_MS);
    await run(SPREAD_MS / 2);
    expect(quiz.calls.read).toHaveBeenCalledTimes(3);
    await quiz.runWaits();
    expect(quiz.calls.read).toHaveBeenCalledTimes(3);
    expect(quiz.waiting()).toEqual([]);
  });

  it('asks for no second read for a push while the read of a new place waits', async () => {
    const quiz = harness('shownRight');
    await quiz.landRead(quizGuestView('shownRight'));
    quiz.session.follow(activity('boardUp'), 'live');

    quiz.session.follow(activity('boardUp'), 'live');

    expect(quiz.waiting()).toHaveLength(1);
  });

  it('reads nothing for a push while the winners are being revealed', async () => {
    const quiz = harness('winnersRevealingThird');
    await quiz.landRead(quizGuestView('winnersRevealingThird'));

    quiz.session.follow(activity('winnersRevealingThird'), 'live');

    expect(quiz.waiting()).toEqual([]);
  });
});
