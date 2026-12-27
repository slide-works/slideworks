import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/client';
import type { AudienceStatus } from '../../guest/useAudience';
import type { AnswerOutcome } from '../../polls/guest/pollApi';
import type { GuestPollView } from '../../polls/types';
import { quizAnswer, quizGuestView, type QuizSample } from '../../test-support/fixtures/quizStates';
import { QuizSession, SPREAD_MS, type QuizCalls } from './quizSession';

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
    // The connection flaps while that one is on its way.
    quiz.session.follow(activity('open'), 'reconnecting');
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
    await new Promise((done) => setTimeout(done, 0));
    expect(quiz.calls.saveName).toHaveBeenCalledWith(CODE, 'Noor', null);
    expect(quiz.view().guest?.name).toBe('Noor');
  });
});
