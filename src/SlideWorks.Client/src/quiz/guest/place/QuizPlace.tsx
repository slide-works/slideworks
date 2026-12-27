import type { QuizActivity, QuizGuest } from '../../types';
import type { QuizPlaceRow } from '../quizState';
import { QUIZ_PLACE_TEST_IDS as IDS } from './testIds';

export type QuizPlaceProps = {
  row: QuizPlaceRow;
  // Its scoring and number of questions.
  quiz: QuizActivity;
  presenter: string;
  // The guest's points and place as read for this state, or null until that read lands.
  standing: QuizGuest | null;
  onChangeName(): void;
};

// TODO: the leaderboard, "Look up" and the final result replace this.
export function QuizPlace({ row }: QuizPlaceProps) {
  return <div data-testid={IDS.root} data-state={row} />;
}
