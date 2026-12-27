import type { QuizResultsAnswer } from '../../quiz/types';
import { QUIZ_RESULTS_TEST_IDS as IDS } from './testIds';
import { letterOf, secondsOf } from './words';

type AnswerCellProps = {
  answer: QuizResultsAnswer;
  options: string[];
};

// One person's answer to one question. Right and wrong are told by a sign and a word, not by the colour alone.
export function AnswerCell({ answer, options }: AnswerCellProps) {
  const { pick, right, elapsedMs } = answer;
  if (pick === null || elapsedMs === null) {
    return (
      <td data-testid={IDS.answer} className="px-3 py-2 align-top text-ink-faint">
        No answer
      </td>
    );
  }
  return (
    <td data-testid={IDS.answer} className="px-3 py-2 align-top">
      <div className={right ? 'font-medium text-ok' : 'text-bad'}>
        {letterOf(pick)} {right ? '✓ right' : '✕ wrong'}
      </div>
      <div dir="auto" className="wrap-anywhere text-ink">
        {options[pick]}
      </div>
      <div className="text-xs text-ink-muted">{secondsOf(elapsedMs)}</div>
    </td>
  );
}
