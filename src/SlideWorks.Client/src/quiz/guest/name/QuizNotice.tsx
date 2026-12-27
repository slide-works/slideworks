import type { QuizNoticeState } from '../quizState';
import { QUIZ_NAME_TEST_IDS as IDS } from './testIds';

export type QuizNoticeProps = QuizNoticeState & {
  presenter: string;
  name: string;
  // The question they joined during, or null.
  fromQuestion: number | null;
  onChange(): void;
};

// TODO: the renamed and assigned notices, whole or as one line, replace this.
export function QuizNotice({ kind, whole }: QuizNoticeProps) {
  return <div data-testid={whole ? IDS.notice : IDS.noticeLine} data-notice={kind} />;
}
