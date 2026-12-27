// What a screen reader is told as a question goes on: that it opened, that the answer counted, that it closed, and the
// verdict. The failed, late and offline lines have roles of their own, and Sending is over at once.
import type { TFunction } from '@slideworks/core/i18n';
import { questionClosed } from '../../../questions/guest/texts';
import type { QuizScoring } from '../../types';
import type { QuizQuestionRow } from '../quizState';
import { answerSent, closedAnswered, closedNotAnswered, firstTapCounts } from '../texts';
import type { QuizVerdictState } from './quizVerdict';
import type { Line } from './useSaidOnce';

export function announcement(
  t: TFunction,
  {
    round,
    row,
    presenter,
    scoring,
    verdict,
  }: {
    round: string | null;
    row: QuizQuestionRow;
    presenter: string;
    scoring: QuizScoring;
    verdict: QuizVerdictState | null;
  },
): Line | null {
  const line = (words: string, more = '') => ({ key: `${round}/${row}${more}`, words });
  switch (row) {
    case 'open':
      return line(firstTapCounts(t, presenter, scoring === 'accuracy'));
    case 'sent':
      return line(answerSent(t));
    case 'closedAnswered':
      return line(closedAnswered(t, presenter));
    case 'closedNotAnswered':
      return line(closedNotAnswered(t));
    case 'unknown':
      return line(questionClosed(t));
    // A corrected answer key changes the outcome, which is said again.
    case 'shown':
      return verdict && line(verdict.words, `/${verdict.outcome}`);
    default:
      return null;
  }
}
