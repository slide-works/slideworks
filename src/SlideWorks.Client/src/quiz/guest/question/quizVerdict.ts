// What a guest is told once the answer is shown: whether theirs was right, their points and their place. It comes from
// the read made at this place in the quiz, never from the tap alone.
import type { TFunction } from '@slideworks/core/i18n';
import type { QuizGuest } from '../../types';
import { noAnswerNoPoints, notThisTime, youGotIt } from '../texts';

export type QuizVerdictState = { outcome: 'right' | 'miss' | 'none'; words: string };

// `correct` is 1-based. The server may leave the points out (the presenter stepped back to an earlier question): the
// verdict then says right or wrong without them, never "+0 points".
export function quizVerdict(
  t: TFunction,
  correct: number,
  answers: string[],
  { answer: mine, gained, place, of }: QuizGuest,
): QuizVerdictState {
  const answer = answers[correct - 1];
  if (mine === null)
    return {
      outcome: 'none',
      words:
        place === null
          ? t('The answer was “{answer}”.', { answer })
          : noAnswerNoPoints(t, place, of),
    };
  if (mine.pick === correct - 1)
    return {
      outcome: 'right',
      words: gained === null || place === null ? t('You got it.') : youGotIt(t, gained, place, of),
    };
  return {
    outcome: 'miss',
    words:
      place === null
        ? t('Not this time. The answer was “{answer}”.', { answer })
        : notThisTime(t, place, of),
  };
}
