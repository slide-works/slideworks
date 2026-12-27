import type { Page } from 'playwright/test';
import type { PresenterSlide } from '../../api/types';
import type { PollControlView } from '../../polls/types';
import { guestView } from '../../test-support/fixtures/guestStates';
import { SLOTS } from '../../test-support/fixtures/layoutSlots/quiz';
import { quizControlView, type QuizSample } from '../../test-support/fixtures/quizStates';
import { stubDeckHub } from '../../test-support/stubDeckHub';
import { stubPollControlApi } from '../../test-support/stubPollControlApi';
import { stubQuizApi } from '../../test-support/stubQuizApi';
import type { QuizControl } from '../types';
import { QUIZ_STRIP_TEST_IDS } from './testIds';

// What the leaderboard's, winners' and remote's specs share. Slide 4 is the quiz, whose steps are 0 start, 1 question,
// 2 board, 3 question, 4 to 7 winners.
export const DECK = 'deck-1';
export const QUIZ = 4;

export const SLIDES = [1, 2, 3, 4].map(
  (number) =>
    (number === QUIZ
      ? { number, layout: 'quiz', slots: SLOTS }
      : { number, layout: 'title', slots: {} }) as PresenterSlide,
);

export function view(
  sample: QuizSample,
  step: number,
  seq = 100,
  changes: Partial<QuizControl> = {},
): PollControlView {
  const sent = quizControlView(sample, { slide: QUIZ, seq });
  return { ...sent, quiz: { ...sent.quiz!, step, ...changes } };
}

export async function stubs(page: Page, shown: PollControlView) {
  const hub = await stubDeckHub(page, { audience: { state: guestView('live').state } });
  await stubPollControlApi(page, DECK, { polls: [shown] });
  const api = await stubQuizApi(page, { deckId: DECK, slide: QUIZ, control: shown });
  return { hub, api };
}

// Past the guard that follows a press and a move of the quiz.
export const settle = (page: Page) => page.clock.runFor(600);

// Opens the remote's quiz strip, which starts folded to one line.
export const unfold = (page: Page) => page.getByTestId(QUIZ_STRIP_TEST_IDS.fold).click();
