import type { PollControlView } from '../../polls/types';
import type { QuizControl } from '../types';
import type { QuizButton } from './quizActions';

type Actions = {
  deckId: string;
  // 1-based, for the names' routes (quiz/api.ts).
  slide: number;
  // The stage's buttons (quizActions). The stage draws them with QuizButtons.
  buttons: QuizButton[];
  busy: boolean;
  onPress(button: QuizButton): void;
};

// What a stage of the panel gets. `view` has the question, its options and the counts; `quiz.correct` is there from
// the start, as only the presenter sees this window.
export type QuizPanelStageProps = Actions & { view: PollControlView; quiz: QuizControl };

// What a stage of the phone remote gets. Someone may see the phone, so `quiz.correct` and `quiz.gotRight` are null
// until the answer is shown, and there are no counts.
export type QuizStripStageProps = Actions & {
  quiz: QuizControl;
  question: string;
  options: string[];
  answered: number;
};
