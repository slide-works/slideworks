// The words the big screen says about scales, ranking and 100 points. Each takes the reader's `t` and calls it with a
// literal, so the extractor finds it. The footer's answer count with its bold number is AnswersCount.tsx.
import type { TFunction } from '@slideworks/core/i18n';

// Kickers, on the slide and on the phone's card.
export const scalesKicker = (t: TFunction, min: number, max: number) =>
  t('Scales · {min} to {max}', { min, max });
export const rankingKicker = (t: TFunction) => t('Ranking');
export const findWinnerKicker = (t: TFunction) => t('Ranking · Find one winner');
export const pointsKicker = (t: TFunction) => t('100 points');
export const quadraticKicker = (t: TFunction) => t('Quadratic voting');

// The footer: the round's state, the round and the note.
export const notOpenState = (t: TFunction) => t('Not open yet');
export const openState = (t: TFunction) => t('Open', { context: 'state' });
export const closedState = (t: TFunction) => t('Closed', { context: 'state' });
export const roundNumber = (t: TFunction, number: number) => t('Round {number}', { number });
export const hiddenNote = (t: TFunction) => t('Results show when the question closes');
export const averagePointsNote = (t: TFunction) => t('Average points per person');
export const totalVotesNote = (t: TFunction) => t('Total votes');
export const tieNote = (t: TFunction) => t('A tie was settled.');

// Numbers beside a row, written in the reader's language: a scale's average, a points average or a vote total, and a
// ranked item's average place.
export const oneDecimal = (t: TFunction, value: number) => t('{value, number, ::.0}', { value });
export const wholeNumber = (t: TFunction, value: number) =>
  t('{value, number, integer}', { value });
export const averageScore = (t: TFunction, average: number) =>
  t('Average {average, number, ::.0}', { average });
export const averagePlace = (t: TFunction, average: number) =>
  t('avg {average, number, ::.0}', { average });

// The run-off.
export const firstChoices = (t: TFunction) => t('First choices');
export const countHeading = (t: TFunction, n: number) => t('Count {n}', { n });
export const lastCount = (t: TFunction) => t('Last count');
// A row's mark, apart from the item's name, so a name cut with an ellipsis keeps it. The message holds its own
// separator, space and dot.
export const outMark = (t: TFunction) => t(' · out');
export const leadsMark = (t: TFunction) => t(' · leads');
export const winsMark = (t: TFunction) => t(' · wins');
export const countNotShown = (t: TFunction, n: number) => t('Count {n} isn’t shown.', { n });
export const countsNotShown = (t: TFunction, from: number, to: number) =>
  t('Counts {from} to {to} aren’t shown.', { from, to });
