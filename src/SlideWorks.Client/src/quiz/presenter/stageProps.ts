import type { ReactNode } from 'react';
import type { PollControlView } from '../../polls/types';
import type { RoomQuiz } from '../slides/roomQuiz';
import type { QuizControl } from '../types';
import type { QuizButton } from './quizActions';
import type { QuizCallId } from './quizMessages';

type Actions = {
  deckId: string;
  // 1-based, for the names' routes (quiz/api.ts).
  slide: number;
  // The stage's buttons (quizActions). The stage draws them with QuizButtons.
  buttons: QuizButton[];
  busy: boolean;
  // The call on its way, which QuizButtons shows on its button.
  pending: QuizCallId | null;
  onPress(button: QuizButton): void;
  // Gives a player a suggested name in place of theirs, through the frame's one request at a time and its error line.
  // Resolves to whether it did, so the stage can read the names again. Ignore a double click's second (detail > 1).
  onRename(player: string): Promise<boolean>;
};

// What a stage of the panel gets. `view` has the question, its options and the counts; `quiz.correct` is there from
// the start, as only the presenter sees this window.
// `keyHint` says what each key does now; the stage places it.
export type QuizPanelStageProps = Actions & {
  view: PollControlView;
  quiz: QuizControl;
  keyHint: ReactNode;
};

// What a stage of the phone remote gets. Someone may see the phone, so `quiz.correct` and `quiz.gotRight` are null
// until the answer is shown, the podium has only what is revealed (remoteQuizOf), and there are no counts.
export type QuizStripStageProps = Actions & {
  quiz: RoomQuiz;
  question: string;
  options: string[];
  answered: number;
};
