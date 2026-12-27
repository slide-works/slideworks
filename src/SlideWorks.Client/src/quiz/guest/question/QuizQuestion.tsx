import type { PollActivity } from '../../../polls/types';
import type { QuizActivity, QuizGuest } from '../../types';
import type { QuizQuestionRow, QuizTap } from '../quizState';
import { QUIZ_QUESTION_TEST_IDS as IDS } from './testIds';

export type QuizQuestionProps = {
  row: QuizQuestionRow;
  // The question, its answers, `correct` once shown, the open round's `clock`, and `quiz` for readyClock and scoring.
  activity: PollActivity & { quiz: QuizActivity };
  presenter: string;
  // The tap on this round, or null. In 'failed' it is the one that was undone.
  tap: QuizTap | null;
  // The server's code for a 'failed' tap, or null when it got no answer.
  refusal: string | null;
  // The guest's points and place as read for this state, or null until that read lands.
  standing: QuizGuest | null;
  onChoose(pick: number): void;
  onChangeName(): void;
};

// TODO: the question's rows of the table, from waiting to shown, replace this. 'unknown' is a closed question before the
// phone knows whether an answer counts: it says the question is closed, and nothing about an answer.
export function QuizQuestion({ row }: QuizQuestionProps) {
  return <div data-testid={IDS.root} data-state={row} />;
}
