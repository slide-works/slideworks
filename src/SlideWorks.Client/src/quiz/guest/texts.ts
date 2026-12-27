// The words of a quiz on a guest's phone. Each takes the reader's `t` and calls it with a literal, so the extractor finds
// it. Places and points are formatted by the message, in the reader's language. Names can be in any script and
// direction. The words the phone shares with the slide, and with a time limit, are re-exported here.
import type { TFunction } from '@slideworks/core/i18n';

export {
  correctTag,
  falseAnswer,
  getReady,
  pickOneKicker,
  pointsTotal,
  quizName,
  secondsLeft,
  secondsTaken,
  trueAnswer,
  trueFalseKicker,
} from '../slides/texts';
export { lateAnswer, offlineWithLimit, tenSecondsLeft } from '../../time/texts';

// The tab, the banner and the chip, where a poll says "poll".
export const quizOpenedOnSlideTab = (t: TFunction) =>
  t('A quiz just opened. It is on the Slide tab.');
export const switchedToQuiz = (t: TFunction) => t('A quiz just opened. Showing the Slide tab.');
export const goToQuiz = (t: TFunction) => t('Go to quiz');
export const quizOpenLabel = (t: TFunction) => t('A quiz is open');
export const quizOpenChip = (t: TFunction) => t('Quiz open · turn upright to answer');

// Picking a name.
export const pickNameHeading = (t: TFunction) => t('Pick a name for the quiz');
export const keptNote = (t: TFunction, presenter: string) =>
  t('{presenter} can see what you answer, and it’s kept with this session.', { presenter });
export const nameHint = (t: TFunction, presenter: string) =>
  t('{said} {rest}', {
    said: t('Everyone in the room can see it. Up to 20 characters.'),
    rest: keptNote(t, presenter),
  });
export const nameBoxLabel = (t: TFunction) => t('Your name in the quiz');
export const suggestAnother = (t: TFunction) => t('Suggest another');
export const playAs = (t: TFunction, name: string) => t('Play as {name}', { name });

// Named. `playingAsLead` stands above a name drawn large; `playingAs` is the whole sentence of a notice.
export const playingAsLead = (t: TFunction) => t('You’re playing as');
export const playingAs = (t: TFunction, name: string) => t('You’re playing as {name}', { name });
export const startsWhenReady = (t: TFunction, presenter: string) =>
  t('The first question starts when {presenter} is ready.', { presenter });
export const changeMyName = (t: TFunction) => t('Change my name');
export const joinedDuring = (t: TFunction, question: number) =>
  t(
    'You joined during question {question, number, integer}, so you can still earn points from here on.',
    { question },
  );

// The presenter renamed the guest: in one sentence, or in the parts of a whole card with the name drawn large.
export const renamedNotice = (t: TFunction, presenter: string, name: string) =>
  t('{presenter} changed your name to {name}. Your points stay with you.', { presenter, name });
export const renamedLead = (t: TFunction, presenter: string) =>
  t('{presenter} changed your name to', { presenter });
export const pointsStay = (t: TFunction) => t('Your points stay with you.');
export const pickAnotherName = (t: TFunction) => t('Pick another name');

// A question.
export const willStartClock = (t: TFunction, presenter: string) =>
  t('{presenter} will start the clock.', { presenter });
export const answerLabel = (t: TFunction, letter: string, text: string) =>
  t('{letter}: {text}', { letter, text });
export function firstTapCounts(t: TFunction, presenter: string, accuracy: boolean): string {
  const said = t('Your first tap counts. {presenter} can see it.', { presenter });
  if (!accuracy) return said;
  return t('{said} {rest}', { said, rest: t('Time only splits ties.') });
}
export const sending = (t: TFunction) => t('Sending…');
export const answerSent = (t: TFunction) => t('Answer sent');
export const answeredAfter = (t: TFunction, seconds: number) =>
  t('after {seconds, number, ::.0} s', { seconds });
export const tapAgain = (t: TFunction) => t('That didn’t send. Tap again.');
export const closedAnswered = (t: TFunction, presenter: string) =>
  t('Question closed. {presenter} will show the answer.', { presenter });
export const closedNotAnswered = (t: TFunction) => t('Question closed. You didn’t send an answer.');

// The answer is shown.
export const youTag = (t: TFunction) => t('You');
export const youGotIt = (t: TFunction, points: number, place: number, total: number) =>
  t(
    'You got it. {points, plural, one {+# point} other {+# points}}. You’re {place, selectordinal, one {#st} two {#nd} few {#rd} other {#th}} of {total, number, integer}.',
    { points, place, total },
  );
export const notThisTime = (t: TFunction, place: number, total: number) =>
  t(
    'Not this time. You’re {place, selectordinal, one {#st} two {#nd} few {#rd} other {#th}} of {total, number, integer}.',
    { place, total },
  );
export const noAnswerNoPoints = (t: TFunction, place: number, total: number) =>
  t(
    'No answer, so no points. You’re {place, selectordinal, one {#st} two {#nd} few {#rd} other {#th}} of {total, number, integer}.',
    { place, total },
  );

// The leaderboard and the final result.
export const leaderboardHeading = (t: TFunction) => t('Leaderboard');
export const finalResultHeading = (t: TFunction) => t('Final result');
export const ordinalPlace = (t: TFunction, place: number) =>
  t('{place, selectordinal, one {#st} two {#nd} few {#rd} other {#th}}', { place });
export const ofPlayersWithPoints = (t: TFunction, total: number, points: number) =>
  t('of {total, number, integer} · {points, plural, one {# point} other {# points}}', {
    total,
    points,
  });
export const movedUp = (t: TFunction, places: number) =>
  t('{places, plural, one {Up # since the last question} other {Up # since the last question}}', {
    places,
  });
export const movedDown = (t: TFunction, places: number) =>
  t(
    '{places, plural, one {Down # since the last question} other {Down # since the last question}}',
    { places },
  );
export const samePlace = (t: TFunction) => t('Same place as before');
export const lookUp = (t: TFunction) => t('Look up');
export const revealingWinners = (t: TFunction, presenter: string) =>
  t('{presenter} is revealing the winners. Your place shows here straight after.', { presenter });
export const rightOf = (t: TFunction, right: number, total: number) =>
  t(
    '{total, plural, one {{right, number, integer} of # right} other {{right, number, integer} of # right}}',
    { right, total },
  );
export const rightOfInTime = (t: TFunction, right: number, total: number, seconds: number) =>
  t(
    '{total, plural, one {{right, number, integer} of # right in {seconds, number, ::.0} s} other {{right, number, integer} of # right in {seconds, number, ::.0} s}}',
    { right, total, seconds },
  );
export const youWon = (t: TFunction) => t('You won. Take a bow.');

// Refusals. `unreachable` is for a request that got no answer at all.
export const unreachable = (t: TFunction) =>
  t('Your phone couldn’t reach the talk. Check your connection, then try again.');

// `code` is the server's `error` for PUT quiz/name ('name') or PUT poll/answer ('answer'). A late answer is `lateAnswer`,
// not a code. A name's refusal is given `taken`, the name sent and the server's suggestion, or null when the response has
// no suggestion. Only `name_taken` has one.
export function quizRefusal(t: TFunction, on: 'answer', code: string): string;
export function quizRefusal(
  t: TFunction,
  on: 'name',
  code: string,
  taken: { name: string; suggestion: string } | null,
): string;
export function quizRefusal(
  t: TFunction,
  on: 'name' | 'answer',
  code: string,
  taken?: { name: string; suggestion: string } | null,
): string {
  if (code === 'no_session') return t('This talk isn’t live any more.');
  if (code === 'no_guest')
    return t(
      'Your browser isn’t keeping this site’s cookie. Allow cookies for this site, then reload the page.',
    );
  if (on === 'answer') return tapAgain(t);
  if (code === 'name_taken' && taken) return t('{name} is taken. How about {suggestion}?', taken);
  switch (code) {
    case 'name_required':
      return t('Type a name first.');
    case 'name_too_long':
      return t('A name can be at most 20 characters.');
    case 'name_refused':
      return t('Please pick another name. This one can’t go on the big screen.');
    case 'too_many_attempts':
      return t('You’re sending too fast. Wait a moment and try again.');
    default:
      return t('Something went wrong on our side. Try again in a moment.');
  }
}
