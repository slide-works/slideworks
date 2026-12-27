// The words of a quiz on the big screen, and on the slide above a guest's card. Each takes the reader's `t` and calls it
// with a literal, so the extractor finds it. Places and points are formatted by the message, in the reader's language.
// The presenter's words are English only and aren't here. The counts with a bold number are QuizCounts.tsx, and the
// footer's answer count is questions/slides/AnswersCount.tsx.
import type { TFunction } from '@slideworks/core/i18n';

export { closedState, openState, wholeNumber } from '../../questions/slides/texts';
export { ringLabel, secondsLeft } from '../../time/texts';

// Kickers, on the slide and on the phone's card. `quizName` is also the word wherever a poll says "Poll".
export const quizName = (t: TFunction) => t('Quiz');
export const pickOneKicker = (t: TFunction) => t('Quiz · Pick one');
export const trueFalseKicker = (t: TFunction) => t('Quiz · True or false');
export const leaderboardKicker = (t: TFunction) => t('Quiz · Leaderboard');
export const winnersKicker = (t: TFunction) => t('Quiz · The winners');

// The two answers of a true-or-false question, in this order.
export const trueAnswer = (t: TFunction) => t('True');
export const falseAnswer = (t: TFunction) => t('False');

// The start screen. `questionsWord` stands under the number, which is drawn large on its own.
export const questionsWord = (t: TFunction, count: number) =>
  t('{count, plural, one {question} other {questions}}', { count });
export const forEachOne = (t: TFunction) => t('for each one');
export const rightAndFast = (t: TFunction) => t('Right and fast');
export const rightIsEnough = (t: TFunction) => t('Right is enough');
export const speedRule = (t: TFunction, points: number) =>
  t('Up to {points, number, integer} points, falling to 0 at the limit', { points });
export const accuracyRule = (t: TFunction, points: number) =>
  t('{points, number, integer} points for a right answer. Time only splits ties', { points });
export const namesShowHere = (t: TFunction) => t('Names show here as people choose them');
// After the names on the wall, the rows of a leaderboard in print, or a shared third place.
export const andMore = (t: TFunction, count: number) =>
  t('{count, plural, one {and # more} other {and # more}}', { count });
export const joinedCount = (t: TFunction, count: number) =>
  t('{count, plural, other {# joined}}', { count });

// A question.
export const getReady = (t: TFunction) => t('Get ready');
export const answersAppear = (t: TFunction) => t('The answers appear with the clock');
export const questionWaiting = (t: TFunction, presenter: string) =>
  t('The question starts when {presenter} is ready', { presenter });
export const answerShowsLater = (t: TFunction, presenter: string) =>
  t('The answer shows when {presenter} reveals it', { presenter });
export const correctTag = (t: TFunction) => t('Correct');
export const gotItRight = (t: TFunction, right: number, answers: number) =>
  t(
    '{answers, plural, one {{right, number, integer} of # got it right} other {{right, number, integer} of # got it right}}',
    { right, answers },
  );

// The leaderboard.
export const afterQuestion = (t: TFunction, question: number, total: number) =>
  t('After question {question, number, integer} of {total, number, integer}', { question, total });
export const biggestClimb = (t: TFunction) => t('Biggest climb');
export const ownPlaceOnPhone = (t: TFunction) => t('Your own place is on your phone');
export const secondsTaken = (t: TFunction, seconds: number) =>
  t('{seconds, number, ::.0} s', { seconds });

// The winners.
export const andTheWinners = (t: TFunction) => t('And the winners are…');
export const oneWinner = (t: TFunction, name: string) => t('{name} wins', { name });
export const twoWinners = (t: TFunction, first: string, second: string) =>
  t('{first} and {second} win', { first, second });
export const shareFirstPlace = (t: TFunction, count: number) =>
  t('{count, plural, one {# person shares first place} other {# people share first place}}', {
    count,
  });
export const nobodyScored = (t: TFunction) => t('Nobody scored this time');
export const pointsTotal = (t: TFunction, points: number) =>
  t('{points, plural, one {# point} other {# points}}', { points });
export const rightInTime = (t: TFunction, right: number, seconds: number) =>
  t(
    '{right, plural, one {# right in {seconds, number, ::.0} s} other {# right in {seconds, number, ::.0} s}}',
    { right, seconds },
  );

// The accessible names of the podium's blocks.
export const podiumPoints = (t: TFunction, place: number, name: string, points: number) =>
  t(
    '{place, selectordinal, one {#st} two {#nd} few {#rd} other {#th}} place: {name}, {points, plural, one {# point} other {# points}}',
    { place, name, points },
  );
export const podiumTimed = (
  t: TFunction,
  place: number,
  name: string,
  right: number,
  seconds: number,
) =>
  t(
    '{place, selectordinal, one {#st} two {#nd} few {#rd} other {#th}} place: {name}, {right, plural, one {# right} other {# right}} in {seconds, number, ::.0} s',
    { place, name, right, seconds },
  );
export const podiumHidden = (t: TFunction, place: number) =>
  t('{place, selectordinal, one {#st} two {#nd} few {#rd} other {#th}} place, not revealed yet', {
    place,
  });
export const podiumEmpty = (t: TFunction, place: number) =>
  t('{place, selectordinal, one {#st} two {#nd} few {#rd} other {#th}} place: nobody', { place });
