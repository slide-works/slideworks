import type { QuizSlots } from '../slides/slots';

export type QuizStepStage = 'start' | 'question' | 'board' | 'winners';

// One step of a quiz slide. `question` is 1-based: the question shown, or the one a leaderboard
// follows; null on the start and winners steps. `revealed` is how many places the winners step
// shows, 0 to 3; 0 on every other step.
export type QuizStep = { stage: QuizStepStage; question: number | null; revealed: number };

const PLACES = 3;

// A quiz slide's steps, in order; a step's number is its index. The server's QuizSteps.Of gives the
// same list (contracts/quiz-steps.json). Empty for slots that don't list questions as objects: a
// slide made on a template's own quiz layout.
export function quizSteps(slots: QuizSlots): QuizStep[] {
  const questions: unknown = slots.questions;
  if (
    !Array.isArray(questions) ||
    questions.length === 0 ||
    !questions.every((q) => typeof q === 'object' && q !== null && !Array.isArray(q))
  ) {
    return [];
  }
  const steps: QuizStep[] = [{ stage: 'start', question: null, revealed: 0 }];
  slots.questions.forEach((question, index) => {
    steps.push({ stage: 'question', question: index + 1, revealed: 0 });
    if (question.leaderboard === true) {
      steps.push({ stage: 'board', question: index + 1, revealed: 0 });
    }
  });
  for (let revealed = 0; revealed <= PLACES; revealed++) {
    steps.push({ stage: 'winners', question: null, revealed });
  }
  return steps;
}
