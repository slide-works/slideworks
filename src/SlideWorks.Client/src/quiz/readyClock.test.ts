import { afterEach, describe, expect, it, vi } from 'vitest';
import { quizActivity, quizControlView } from '../test-support/fixtures/quizStates';
import { receivedActivity, receivedClock } from '../time/received';
import { readyClock } from './readyClock';

afterEach(() => {
  vi.restoreAllMocks();
});

const arriveAt = (at: number) => vi.spyOn(performance, 'now').mockReturnValue(at);

describe('a quiz that arrives', () => {
  it('has its activity stamped, with or without a clock', () => {
    arriveAt(5000);

    const ready = receivedActivity({ activity: quizActivity('ready') });
    const open = receivedActivity({ activity: quizActivity('open') });

    expect(ready.activity.clock).toBeUndefined();
    expect(ready.activity.quiz?.receivedAt).toBe(5000);
    expect(open.activity.quiz?.receivedAt).toBe(5000);
    expect(open.activity.clock?.receivedAt).toBe(5000);
  });

  it('has its control view stamped', () => {
    arriveAt(5000);

    expect(receivedClock(quizControlView('ready')).quiz?.receivedAt).toBe(5000);
  });

  it('leaves a record with nothing timed as it is', () => {
    const record = { activity: { question: 'Q', clock: undefined } };

    expect(receivedActivity(record)).toBe(record);
  });
});

describe('readyClock', () => {
  it('closes opensInMs after the server’s now, counted from the arrival', () => {
    arriveAt(5000);
    const quiz = receivedClock(quizControlView('ready')).quiz!;

    expect(readyClock(quiz)).toEqual({
      closesAt: quiz.now + quiz.opensInMs!,
      limitMs: 3000,
      now: quiz.now,
      receivedAt: 5000,
    });
  });

  it('is null when the question is not ready, or the message was never stamped', () => {
    arriveAt(5000);

    expect(readyClock(receivedClock(quizControlView('open')).quiz)).toBeNull();
    expect(readyClock(quizControlView('ready').quiz)).toBeNull();
    expect(readyClock(undefined)).toBeNull();
  });
});
