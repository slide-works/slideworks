import { ApiError } from '../../api/client';
import type { QuizActionId } from './quizActions';

// What a call can be: a press's, or removing a name.
export type QuizCallId = Exclude<QuizActionId, 'next'> | 'rename';

const REFUSALS: Readonly<Record<string, string>> = {
  not_live: 'Go live to run the quiz.',
  wrong_phase: 'The quiz has moved on. Try again.',
};

const FAILED: Readonly<Record<QuizCallId, string>> = {
  start: "Couldn't start the question.",
  close: "Couldn't close the question.",
  time: "Couldn't add the time.",
  answer: "Couldn't show the answer.",
  replay: "Couldn't run the question again.",
  again: "Couldn't start the quiz again.",
  rename: "Couldn't remove the name.",
};

// The sentence for a quiz call that failed, never its code, or null when there is nothing to tell: a 404 after close
// means the question closed on a slide that no longer reads as a quiz.
export function quizActionFailed(action: QuizCallId, failure: unknown): string | null {
  if (failure instanceof ApiError) {
    if (failure.status === 404)
      return action === 'close' ? null : 'This slide is no longer a quiz.';
    if (failure.status === 403) return "You can't present this deck.";
    const refusal = REFUSALS[failure.message];
    if (refusal !== undefined) return refusal;
  }
  return `${FAILED[action]} Check your connection and try again.`;
}
