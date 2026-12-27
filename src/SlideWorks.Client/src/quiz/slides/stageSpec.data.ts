// The quiz of the design, its hardest texts, and the presenter's view of it at each state, with clocks that stand
// still: they arrive later than any performance.now(), so none of their time has passed.
import type { PollControlView } from '../../polls/types';
import type { QuizSlots } from '../../slides/slots';
import { quizControlView, type QuizSample } from '../../test-support/fixtures/quizStates';
import type { QuizControl } from '../types';

export const SLOTS: QuizSlots = {
  title: 'On-call basics: what did you learn?',
  questions: [
    {
      question: 'A deploy goes wrong. What do you do first?',
      kind: 'pick',
      options: ['Find out who wrote it', 'Roll it back', 'Write a fix', 'Ask in the team chat'],
    },
    { question: 'Rolling back a deploy also undoes its database changes.', kind: 'true-false' },
  ],
};

// 120 characters and four of 60, in wide letters.
export const HARD_QUESTION =
  'WHEN A DEPLOY MOVES MONEY AND WAKES MANY PEOPLE AT MIDNIGHT, WHICH OF THE MANY THINGS WOULD YOU WANT TO DO FIRST OF ALL?';
export const HARD_SLOTS: QuizSlots = {
  title: 'On-call basics: what did you learn?',
  questions: ['W', 'M', 'G', 'O'].map((letter) => ({
    question: HARD_QUESTION,
    kind: 'pick' as const,
    options: ['W', 'M', 'G', 'O'].map((first) =>
      `${first} ${`${letter}${letter}${letter}${letter}${letter}${letter} `.repeat(9)}`.slice(
        0,
        60,
      ),
    ),
  })),
};

// 20 wide characters, Thai, Arabic and emoji.
export const HARD_NAMES = [
  'WWWWWWWWWWWWWWWWWWWW',
  'สมชาย ใจดีมากที่สุด',
  'محمد عبد الرحمن',
  '🦄🚀🎉🐙🦊🐼🐸🦉🐝🦋',
  'Table 4 Steve',
];

export const names = (count: number) =>
  Array.from({ length: count }, (_, index) => `Guest ${index + 1}`);

const FROZEN = Number.MAX_SAFE_INTEGER;

export function view(
  sample: QuizSample,
  quiz: Partial<QuizControl> = {},
  poll: Partial<PollControlView> = {},
): PollControlView {
  const sent = quizControlView(sample);
  return {
    ...sent,
    ...(sent.clock && { clock: { ...sent.clock, receivedAt: FROZEN } }),
    ...poll,
    quiz: { ...sent.quiz!, receivedAt: FROZEN, ...quiz },
  };
}

export const startView = (wall: string[], ready: number, extra: Partial<QuizControl> = {}) =>
  view('startNamed', { wall, ready, ...extra });
