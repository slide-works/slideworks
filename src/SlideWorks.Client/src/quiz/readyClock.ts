import type { RoundClock } from '../time/types';
import type { QuizActivity } from './types';

// The 3 seconds before a question opens (C7).
const READY_MS = 3000;

// The Get ready countdown as a clock for useCountdown, whose seconds are then 3, 2, 1: null unless the question is ready.
// Takes PollActivity.quiz or PollControlView.quiz as it arrived (received.ts). As any clock's, the component that counts
// it is mounted only while it isn't null.
export function readyClock(
  quiz: Pick<QuizActivity, 'opensInMs' | 'now' | 'receivedAt'> | undefined,
): RoundClock | null {
  if (quiz === undefined || quiz.opensInMs === null || quiz.receivedAt === undefined) return null;
  const { now, opensInMs, receivedAt } = quiz;
  return { closesAt: now + opensInMs, limitMs: READY_MS, now, receivedAt };
}
