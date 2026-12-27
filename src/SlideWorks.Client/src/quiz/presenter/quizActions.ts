import type { QuizStep } from '../quizSteps';
import type { QuizControl } from '../types';

// What a press does: a route of C7, or `next`, a move to the quiz's following step.
export type QuizActionId = 'start' | 'close' | 'time' | 'answer' | 'replay' | 'again' | 'next';

export type QuizButton = {
  action: QuizActionId;
  label: string;
  // `quiet` is the small one under the others.
  tone: 'primary' | 'stop' | 'plain' | 'quiet';
  // Asked before it is done.
  confirm?: string;
};

export type QuizActions = {
  buttons: QuizButton[];
  // P and A (C13). → is the window's own key.
  keys: { togglePoll?: QuizActionId; showAnswer?: QuizActionId };
};

const REVEALS = ['Reveal third place', 'Reveal second place', 'Reveal the winner'];

const PLAY_AGAIN: QuizButton = {
  action: 'again',
  label: 'Play the quiz again',
  tone: 'primary',
  confirm: 'Play again from the start? Names stay and points start again.',
};

const REPLAY: QuizButton = {
  action: 'replay',
  label: 'Run this question again',
  tone: 'quiet',
  confirm: 'Run this question again? The answers to it are replaced.',
};

const next = (label: string): QuizButton => ({ action: 'next', label, tone: 'primary' });

// The name of the step after the quiz's own, or null at the last one.
function nextButton(quiz: QuizControl, steps: readonly QuizStep[]): QuizButton | null {
  const following = steps[quiz.step + 1];
  if (following === undefined) return null;
  if (following.stage === 'board') return next('Leaderboard');
  if (following.stage === 'question') {
    if (following.question === 1) return next('First question');
    return next(following.question === quiz.of ? 'Last question' : 'Next question');
  }
  if (quiz.stage !== 'winners') return next('Reveal the winners');
  return next(REVEALS[quiz.revealed]);
}

// The buttons and keys for the quiz as the presenter has it (C13), the same for the panel and the phone remote.
// `steps` are the slide's (quizSteps), which say what comes next.
export function quizActions(quiz: QuizControl, steps: readonly QuizStep[]): QuizActions {
  const forward = nextButton(quiz, steps);
  const onward = forward === null ? [] : [forward];
  // With nobody scored there is nobody to reveal: the quiz can be played again from the first winners step.
  if (quiz.stage === 'winners' && quiz.podium === null) return { buttons: [PLAY_AGAIN], keys: {} };
  if (quiz.stage === 'winners')
    return { buttons: onward.length > 0 ? onward : [PLAY_AGAIN], keys: {} };
  if (quiz.stage !== 'question') return { buttons: onward, keys: {} };
  switch (quiz.phase) {
    case 'waiting':
      return {
        buttons: [{ action: 'start', label: 'Start the question', tone: 'primary' }],
        keys: { togglePoll: 'start' },
      };
    case 'ready':
      return {
        buttons: [{ action: 'start', label: 'Start the clock now', tone: 'primary' }],
        keys: { togglePoll: 'start' },
      };
    case 'open':
      return {
        buttons: [
          { action: 'close', label: 'Close question', tone: 'stop' },
          { action: 'time', label: 'Add 10 seconds', tone: 'plain' },
        ],
        keys: { togglePoll: 'close' },
      };
    case 'closed':
      return {
        buttons: [{ action: 'answer', label: 'Show the answer', tone: 'primary' }, REPLAY],
        keys: { showAnswer: 'answer' },
      };
    case 'shown':
      return { buttons: [...onward, REPLAY], keys: {} };
    case null:
      return { buttons: [], keys: {} };
  }
}
