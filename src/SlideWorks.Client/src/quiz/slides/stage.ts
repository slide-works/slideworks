// What QuizLayout hands the stage it draws, one component per stage of a quiz slide, and which step that is.
import type { QuizQuestion, QuizSlots } from '../../slides/slots';
import type { RoundClock } from '../../time/types';
import { quizSteps, type QuizStep } from '../quizSteps';
import type { RoomQuiz } from './roomQuiz';

// The live quiz at the step being drawn, as the big screen may know it: the presenter view's `quiz` without what the
// room can't see yet (roomQuiz.ts), with the poll's own `answered`, `counts` (null while the room can't see them) and
// `clock` beside it.
export type QuizLive = {
  quiz: RoomQuiz;
  answered: number;
  counts: number[] | null;
  clock?: RoundClock;
};

// Every stage gets the slide's slots and `live`, which is null without live data. `arriving` is true while the deck is
// live and the quiz's own step isn't the one being drawn: `live` is null then too, and the stage must show nothing the
// room may not see yet, such as a question's options before it opens.
type StageProps = { slots: QuizSlots; live: QuizLive | null; arriving: boolean };

export type StartStageProps = StageProps;

// `number` is the question's, 1-based; `question` is that question's slots.
// `options` are the texts to draw, True and False included, and empty until the question has opened. QuizLayout always
// gives them; a stage draws these, not `question.options`.
export type QuestionStageProps = StageProps & {
  number: number;
  question: QuizQuestion;
  options?: string[];
};

// `after` is the 1-based number of the question the leaderboard follows.
export type BoardStageProps = StageProps & { after: number };

// `revealed` is how many places the step shows, 0 to 3.
export type WinnersStageProps = StageProps & { revealed: number };

const isText = (value: unknown) => typeof value === 'string';

// A question of ours is true-false, whose answers are words of the app, or lists its options. A phone's slots blank
// the questions it mustn't see to an empty text and `options: []`, which still counts.
function isQuestion({ question, kind, options }: QuizQuestion): boolean {
  if (!isText(question)) return false;
  if (options === undefined) return kind === 'true-false';
  return Array.isArray(options) && options.every(isText);
}

// The step a quiz slide draws for `step`, held within its steps, or null for slots that aren't a quiz's (a template's
// own quiz layout): those have no stages, only a title. A quiz has a text title and questions of ours.
export function quizStepAt(slots: QuizSlots, step: number): QuizStep | null {
  const steps = quizSteps(slots);
  if (steps.length === 0 || !isText(slots.title) || !slots.questions.every(isQuestion)) return null;
  return steps[Math.min(Math.max(step, 0), steps.length - 1)] ?? null;
}
