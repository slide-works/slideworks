// What QuizLayout hands the stage it draws, one component per stage of a quiz slide, and which step that is.
import type { QuizQuestion, QuizSlots } from '../../slides/slots';
import type { RoundClock } from '../../time/types';
import { quizSteps, type QuizStep } from '../quizSteps';
import type { QuizControl } from '../types';

// The live quiz at the step being drawn, as the big screen may know it: the presenter view's `quiz`, with the poll's
// own `answered`, `counts` (null while the room can't see them) and `clock` beside it.
export type QuizLive = {
  quiz: QuizControl;
  answered: number;
  counts: number[] | null;
  clock?: RoundClock;
};

// Every stage gets the slide's slots and `live`, which is null without live data.
type StageProps = { slots: QuizSlots; live: QuizLive | null };

export type StartStageProps = StageProps;

// `number` is the question's, 1-based; `question` is that question's slots.
export type QuestionStageProps = StageProps & { number: number; question: QuizQuestion };

// `after` is the 1-based number of the question the leaderboard follows.
export type BoardStageProps = StageProps & { after: number };

// `revealed` is how many places the step shows, 0 to 3.
export type WinnersStageProps = StageProps & { revealed: number };

const isText = (value: unknown) => typeof value === 'string';

// The step a quiz slide draws for `step`, held within its steps, or null for slots that aren't a quiz's (a template's
// own quiz layout): those have no stages, only a title.
export function quizStepAt(slots: QuizSlots, step: number): QuizStep | null {
  const steps = quizSteps(slots);
  if (
    steps.length === 0 ||
    !slots.questions.every(
      ({ question, options }) =>
        isText(question) &&
        (options === undefined || (Array.isArray(options) && options.every(isText))),
    )
  ) {
    return null;
  }
  return steps[Math.min(Math.max(step, 0), steps.length - 1)] ?? null;
}
