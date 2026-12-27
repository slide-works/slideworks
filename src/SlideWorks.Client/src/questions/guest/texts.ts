// The words on a guest's card for scales, ranking and 100 points. Each takes the reader's `t` and calls it with a
// literal, so the extractor finds it. A card's kicker and round are the slide's words.
import type { TFunction } from '@slideworks/core/i18n';
import type { PollFailure } from '../../polls/guest/pollErrorText';

export {
  findWinnerKicker,
  gridKicker,
  guessKicker,
  ideaPlaceLabel,
  pinKicker,
  pointsKicker,
  quadraticKicker,
  rankingKicker,
  roundNumber,
  scalesKicker,
  wholeNumber,
} from '../slides/texts';

export const privacyNote = (t: TFunction, presenter: string) =>
  t('Private: {presenter} sees totals only', { presenter });

// The chip over a slide in landscape while a question is open.
export const questionOpenChip = (t: TFunction) => t('Question open · turn upright to answer');

// The Questions tab, when a question to answer opens: the Slide tab's dot, the announcement and the banner.
export const openDotLabel = (t: TFunction) => t('A question to answer is open');
export const switchedToSlide = (t: TFunction) =>
  t('There’s a new question to answer. Showing the Slide tab.');
export const openedOnSlideTab = (t: TFunction) =>
  t('There’s a new question to answer. It is on the Slide tab.');
export const goToSlide = (t: TFunction) => t('Go to slide');

// Not opened yet.
export const notOpenYet = (t: TFunction, presenter: string) =>
  t('{presenter} hasn’t opened this question yet. It opens by itself, so keep this page open.', {
    presenter,
  });

// Progress while choosing.
export const ratedProgress = (t: TFunction, done: number, total: number) =>
  t('{done} of {total} rated', { done, total });
export const tapFirstChoice = (t: TFunction) => t('Tap your first choice');
export const rankedProgress = (t: TFunction, done: number, total: number) =>
  t('{done} of {total} ranked', { done, total });
export const pointsLeft = (t: TFunction, left: number) =>
  t('{left, plural, one {# point left} other {# points left}}', { left });
export const useAllPoints = (t: TFunction) => t('Use all 100 to send');
export const allPointsUsed = (t: TFunction) => t('All 100 used');
export const voteCost = (t: TFunction, points: number) => t('costs {points}', { points });
export const yourIdeas = (t: TFunction) => t('Your ideas');
export const placedProgress = (t: TFunction, done: number, total: number) =>
  t('{done} of {total} placed', { done, total });
// Above the grid's pad: which idea is being placed.
export const ideaOfTotal = (t: TFunction, n: number, total: number) =>
  t('{n} of {total}', { n, total });
export const guessHint = (t: TFunction, lowest: number, highest: number) =>
  t('Type a whole number from {lowest, number, integer} to {highest, number, integer}.', {
    lowest,
    highest,
  });
export const tapToPin = (t: TFunction) => t('Tap the picture to drop your pin.');
export const dragPin = (t: TFunction) => t('Drag the pin to move it.');

// A guess once the real number is shown, which stands alone above the sentence about the guest's own.
export const realNumberIs = (t: TFunction) => t('The real number is');
// `away` is the distance from the real number: 0 is exactly right. `standing` is the guest view's `guess`; leave it out
// while it hasn't come.
export function guessShown(
  t: TFunction,
  guess: number,
  away: number,
  standing?: { further: number; others: number },
): string {
  if (away === 0) return t('You said {guess, number, integer}. That’s it.', { guess });
  const said = t('You said {guess, number, integer}, which is {away, number, integer} away.', {
    guess,
    away,
  });
  if (!standing) return said;
  return t('{said} {rest}', { said, rest: furtherOff(t, standing.further, standing.others) });
}

// How the others did, in a sentence of its own for each case that would read badly as "0 of the other 1".
function furtherOff(t: TFunction, further: number, others: number): string {
  if (others === 0) return t('Nobody else answered.');
  if (others === 1)
    return further === 0
      ? t('The one other answer wasn’t further off.')
      : t('The one other answer was further off.');
  if (further === 0)
    return t('None of the other {others, number, integer} were further off.', { others });
  if (further === others)
    return t('All of the other {others, number, integer} were further off.', { others });
  return t(
    '{further, plural, one {# of the other {others, number, integer} was further off.} other {# of the other {others, number, integer} were further off.}}',
    { further, others },
  );
}

// Sending. Each `…Label` is its button's accessible name.
export const changeLater = (t: TFunction) => t('You can change it later');
export const sendAnswer = (t: TFunction) => t('Send answer');
export const sendAnswerLabel = (t: TFunction, question: string) =>
  t('Send answer: {question}', { question });
export const sendingAnswer = (t: TFunction) => t('Sending your answer…');
export const offlineKept = (t: TFunction) =>
  t('You’re offline. Your answer is saved on this phone and goes when you’re back.');

// The question changed under an answer that was on its way.
export const questionChanged = (t: TFunction, presenter: string) =>
  t('{presenter} changed the question. Send this answer again?', { presenter });
export const answeredElsewhere = (t: TFunction) =>
  t('You answered this somewhere else. Send this answer instead?');
export const sendIt = (t: TFunction) => t('Send it');
export const sendItLabel = (t: TFunction, question: string) =>
  t('Send it: {question}', { question });
export const clear = (t: TFunction) => t('Clear');
export const clearLabel = (t: TFunction, question: string) => t('Clear: {question}', { question });

// A failed send.
export const notSent = (t: TFunction) => t('Your answer wasn’t sent.');
export const somethingWrong = (t: TFunction) => t('Something went wrong.');
export const sendAgain = (t: TFunction) => t('Send again');
export const sendAgainLabel = (t: TFunction, question: string) =>
  t('Send again: {question}', { question });

// Why it failed, one sentence per refusal, so no code reaches a guest. Every `values…` rule the server names, and
// `picks: required` (the question turned into a poll), means the answer no longer fits.
export function questionErrorText(failure: PollFailure, t: TFunction): string {
  if (failure.kind === 'network')
    return t('Your phone couldn’t reach the talk. Check your connection, then try again.');
  if (failure.kind === 'closedBeforeSent')
    return t('The question closed before your answer could be sent.');
  const { code } = failure;
  if (code.startsWith('values') || code === 'picks: required')
    return t('That answer doesn’t fit this question any more. Check it, then send it again.');
  switch (code) {
    case 'too_many_answers':
      return t(
        'You’ve changed your answer a lot in the last minute. Wait a moment, then send it again.',
      );
    case 'too_many_attempts':
      return t('Too many tries from this network right now. Wait a moment, then try again.');
    case 'no_session':
      return t('This talk isn’t live any more.');
    case 'no_guest':
      return t(
        'Your browser isn’t keeping this site’s cookie. Allow cookies for this site, then reload the page.',
      );
    default:
      return t('Something went wrong on our side. Try again in a moment.');
  }
}

// Sent.
export const answerSent = (t: TFunction) => t('Answer sent');
export const answersSoFar = (t: TFunction, count: number) =>
  t('{count, plural, one {# answer so far} other {# answers so far}}', { count });
export const resultsLater = (t: TFunction, presenter: string) =>
  t('Results show on the big screen when {presenter} closes the question.', { presenter });
export const changeAnswer = (t: TFunction) => t('Change my answer');
export const changeAnswerLabel = (t: TFunction, question: string) =>
  t('Change my answer: {question}', { question });
export const canChangeNow = (t: TFunction) => t('You can change your answer now.');

// The room's number beside an item: a scale's average, a points average or total, a ranked item's place.
export const roomAverage = (t: TFunction, value: number) =>
  t('Room {value, number, ::.0}', { value });
export const roomPoints = (t: TFunction, value: number) =>
  t('Room {value, number, integer}', { value });
export const roomPlace = (t: TFunction, place: number) => t('Room: {place, number}', { place });

// Closed.
export const questionClosed = (t: TFunction) => t('Question closed');
export const answersCount = (t: TFunction, count: number) =>
  t('{count, plural, one {# answer} other {# answers}}', { count });
export const unusedPoints = (t: TFunction) =>
  t('You hadn’t used all your points, so nothing was sent.');
export const unfinished = (t: TFunction) => t('You hadn’t finished, so nothing was sent.');
export const neverSent = (t: TFunction) => t('You didn’t tap Send, so nothing was sent.');
export const noAnswer = (t: TFunction) => t('You didn’t send an answer for this one.');
export const joinedLate = (t: TFunction) => t('You joined after this question closed.');

// Accessible names of the inputs' buttons.
export const scoreLabel = (t: TFunction, score: number, statement: string) =>
  t('{score} for {statement}', { score, statement });
export const rankedLabel = (t: TFunction, item: string, place: number) =>
  t('{item}, place {place}', { item, place });
export const notRankedLabel = (t: TFunction, item: string) => t('{item}, not ranked', { item });
export const fiveMoreLabel = (t: TFunction, option: string) => t('5 more for {option}', { option });
export const fiveFewerLabel = (t: TFunction, option: string) =>
  t('5 fewer for {option}', { option });
export const oneMoreVoteLabel = (t: TFunction, option: string) =>
  t('1 more vote for {option}', { option });
export const oneFewerVoteLabel = (t: TFunction, option: string) =>
  t('1 fewer vote for {option}', { option });

// The grid and the pin: the pad's name, the buttons that go between ideas, and the two sliders.
export const placeItemLabel = (t: TFunction, item: string) => t('Place {item}', { item });
export const previousIdeaLabel = (t: TFunction) => t('Previous idea');
export const nextIdeaLabel = (t: TFunction) => t('Next idea');
export const dropPinLabel = (t: TFunction) => t('Drop your pin');
// A grid's slider is named by its axis's two labels, a pin's by these two.
export const axisLabel = (t: TFunction, low: string, high: string) =>
  t('From {low} to {high}', { low, high });
export const acrossLabel = (t: TFunction) => t('Across');
export const downLabel = (t: TFunction) => t('Down');
export const sliderValue = (t: TFunction, value: number) =>
  t('{value, number, integer} of 100', { value });
// A slider's value while its idea or pin has no place yet.
export const notPlaced = (t: TFunction) => t('Not placed yet');

// The number field of a guess.
export const guessFieldLabel = (t: TFunction) => t('Your guess');
