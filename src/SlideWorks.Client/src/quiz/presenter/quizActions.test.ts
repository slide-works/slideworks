import { describe, expect, it } from 'vitest';
import { ApiError } from '../../api/client';
import { quizControlView } from '../../test-support/fixtures/quizStates';
import type { QuizStep } from '../quizSteps';
import type { QuizControl } from '../types';
import { quizActions } from './quizActions';
import { quizActionFailed } from './quizMessages';

const step = (
  stage: QuizStep['stage'],
  question: number | null = null,
  revealed = 0,
): QuizStep => ({
  stage,
  question,
  revealed,
});

// Three questions with a board after the second: 0 start, 1, 2, 3 board, 4, then the winners at 5 to 8.
const STEPS: QuizStep[] = [
  step('start'),
  step('question', 1),
  step('question', 2),
  step('board', 2),
  step('question', 3),
  step('winners', null, 0),
  step('winners', null, 1),
  step('winners', null, 2),
  step('winners', null, 3),
];

function at(index: number, phase: QuizControl['phase'] = null): QuizControl {
  const { stage, question, revealed } = STEPS[index];
  const { podium } = quizControlView('winnersDone').quiz!;
  const open = quizControlView('open').quiz!;
  return { ...open, step: index, stage, question, revealed, phase, of: 3, podium };
}

const actions = (quiz: QuizControl) => {
  const { buttons, keys } = quizActions(quiz, STEPS);
  return { buttons: buttons.map((b) => b.label), keys };
};

describe('quizActions', () => {
  it('offers only Play the quiz again from the first winners step when nobody scored', () => {
    const nobody = quizControlView('winnersNobodyScored').quiz!;
    expect(nobody.podium).toBeNull();
    expect(actions({ ...at(5), podium: null })).toEqual({
      buttons: ['Play the quiz again'],
      keys: {},
    });
  });

  it.each([
    ['start', at(0), ['First question'], {}],
    ['waiting', at(1, 'waiting'), ['Start the question'], { togglePoll: 'start' }],
    ['ready', at(1, 'ready'), ['Start the clock now'], { togglePoll: 'start' }],
    ['open', at(1, 'open'), ['Close question', 'Add 10 seconds'], { togglePoll: 'close' }],
    [
      'closed',
      at(1, 'closed'),
      ['Show the answer', 'Run this question again'],
      { showAnswer: 'answer' },
    ],
    ['shown, then a question', at(1, 'shown'), ['Next question', 'Run this question again'], {}],
    ['shown, then a board', at(2, 'shown'), ['Leaderboard', 'Run this question again'], {}],
    [
      'shown, then the winners',
      at(4, 'shown'),
      ['Reveal the winners', 'Run this question again'],
      {},
    ],
    ['board', at(3), ['Last question'], {}],
    ['winners, none', at(5), ['Reveal third place'], {}],
    ['winners, third', at(6), ['Reveal second place'], {}],
    ['winners, second', at(7), ['Reveal the winner'], {}],
    ['winners, all', at(8), ['Play the quiz again'], {}],
  ])('%s', (_, quiz, buttons, keys) => {
    expect(actions(quiz)).toEqual({ buttons, keys });
  });

  it('asks before a replay and before playing again, and nothing else', () => {
    const asked = [at(1, 'closed'), at(8), at(1, 'open')].flatMap((quiz) =>
      quizActions(quiz, STEPS)
        .buttons.filter((b) => b.confirm !== undefined)
        .map((b) => [b.action, b.confirm]),
    );
    expect(asked).toEqual([
      ['replay', 'Run this question again? The answers to it are replaced.'],
      ['again', 'Play again from the start? Names stay and points start again.'],
    ]);
  });
});

describe('quizActionFailed', () => {
  it('says nothing of a 404 after close, and a sentence for every other failure', () => {
    expect(quizActionFailed('close', new ApiError('Not Found', 404))).toBeNull();
    expect(quizActionFailed('start', new ApiError('Not Found', 404))).toBe(
      'This slide is no longer a quiz.',
    );
    // The quiz had moved, likely by another device: the new state is shown without a word.
    expect(quizActionFailed('close', new ApiError('wrong_phase', 409))).toBeNull();
    expect(quizActionFailed('time', new ApiError('not_live', 409))).toBe(
      'Go live to run the quiz.',
    );
    expect(quizActionFailed('answer', new TypeError('offline'))).toBe(
      "Couldn't show the answer. Check your connection and try again.",
    );
  });
});
