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
export const gridKicker = (t: TFunction) => t('2×2 grid');
export const guessKicker = (t: TFunction) => t('Guess the number');
export const pinKicker = (t: TFunction) => t('Pin on image');

// The footer: the round's state, the round and the note.
export const notOpenState = (t: TFunction) => t('Not open yet');
export const openState = (t: TFunction) => t('Open', { context: 'state' });
export const closedState = (t: TFunction) => t('Closed', { context: 'state' });
export const roundNumber = (t: TFunction, number: number) => t('Round {number}', { number });
export const hiddenNote = (t: TFunction) => t('Results show when the question closes');
export const averagePointsNote = (t: TFunction) => t('Average points per person');
export const totalVotesNote = (t: TFunction) => t('Total votes');
export const tieNote = (t: TFunction) => t('A tie was settled.');
export const gridNote = (t: TFunction) => t('Large: the average. Small: each answer.');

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

// The grid, for a screen reader: an idea and where its average is, in the words of the four axis labels. `across` is
// from the low end of x and `up` from the low end of y, both out of 100.
export const ideaPlaceLabel = (
  t: TFunction,
  item: string,
  place: { across: number; up: number },
  x: readonly [string, string],
  y: readonly [string, string],
) =>
  t(
    '{item}: {across, number, integer} of 100 from {xLow} to {xHigh}, {up, number, integer} of 100 from {yLow} to {yHigh}',
    { item, ...place, xLow: x[0], xHigh: x[1], yLow: y[0], yHigh: y[1] },
  );

// Guess the number.
export const guessOnPhone = (t: TFunction, lowest: number, highest: number) =>
  t('Guess on your phone, from {lowest, number, integer} to {highest, number, integer}', {
    lowest,
    highest,
  });
export const middleGuess = (t: TFunction, n: number) =>
  t('Middle guess: {n, number, integer}', { n });
export const realNumber = (t: TFunction) => t('the real number');

// Pin on image, for a screen reader. A region is a ninth of the picture, as the server names it.
export type PinRegion =
  | 'topLeft'
  | 'top'
  | 'topRight'
  | 'left'
  | 'middle'
  | 'right'
  | 'bottomLeft'
  | 'bottom'
  | 'bottomRight';
export const pinCount = (t: TFunction, count: number) =>
  t('{count, plural, one {# pin} other {# pins}}', { count });
export const busiestPart = (t: TFunction, region: PinRegion) =>
  t(
    'Busiest part of the picture: {region, select, topLeft {top left} top {top} topRight {top right} left {left} right {right} bottomLeft {bottom left} bottom {bottom} bottomRight {bottom right} other {middle}}',
    { region },
  );
