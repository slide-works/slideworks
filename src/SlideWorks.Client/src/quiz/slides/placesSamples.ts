// The quiz slide the leaderboard's and the winners' specs draw, on the steps the samples of quiz.json stand on: step 0
// start, 1 and 2 the questions, 3 the board after the second, 4 the third question and 5 to 8 the winners.
import type { PollControlView } from '../../polls/types';
import type { RenderableSlide } from '../../slides/SlideRenderer';
import type { QuizSlots, SlideDeck } from '../../slides/slots';
import { lookViewOf } from '../../test-support/fixtures/lookViewOf';
import { quizControlView, type QuizSample } from '../../test-support/fixtures/quizStates';
import type { QuizControl, QuizRow } from '../types';

// The quiz is slide 3.
const NUMBER = 3;

const question = (text: string, leaderboard = false) => ({
  question: text,
  kind: 'true-false' as const,
  leaderboard,
});

export const THREE: QuizSlots = {
  title: 'On-call basics: what did you learn?',
  questions: [
    question('A page is not a task.'),
    question('An incident ends when the alert stops.', true),
    question('Roll back first.'),
  ],
};

// The board after the first question is on step 2.
export const EARLY: QuizSlots = {
  title: THREE.title,
  questions: [question('A page is not a task.', true), question('Roll back first.')],
};

export const deckIn = (palette = 'cobalt'): SlideDeck => ({
  title: 'On-call basics',
  author: 'Sam Rivera',
  parts: [],
  look: lookViewOf('talk', palette),
  deepDives: [],
});

export const slideOf = (slots: QuizSlots) =>
  ({
    number: NUMBER,
    layout: 'quiz',
    part: null,
    deepDive: false,
    surface: 'dark',
    slots,
  }) as RenderableSlide;

// A sample as the presenter has it, on this slide, with some of its quiz changed.
export function viewOf(sample: QuizSample, change: Partial<QuizControl> = {}): PollControlView {
  const sent = quizControlView(sample, { slide: NUMBER });
  return { ...sent, quiz: { ...sent.quiz!, ...change } };
}

export const stepOf = (control: PollControlView) => control.quiz!.step;

// Three names of 20 wide characters.
export const WIDE = ['WWWWWWWWWWWWWWWWWWWW', 'MMMMMMMMMMMMMMMMMMMM', '@@@@@@@@@@@@@@@@@@@@'];

export const player = (
  name: string,
  place: number,
  points: number,
  moved: number | null = 0,
): QuizRow => ({
  player: `player-${name}`,
  name,
  points,
  right: 20,
  timeMs: 1_200_000,
  place,
  moved,
});
