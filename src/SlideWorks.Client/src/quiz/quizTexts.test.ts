import { createI18n, type TFunction, type UiLanguage } from '@slideworks/core/i18n';
import { createElement, type ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider';
import * as guest from './guest/texts';
import { PlayedCount, PlayingCount, ReadyCount } from './slides/QuizCounts';
import * as slides from './slides/texts';

type Say = (t: TFunction) => string;
type Texts = typeof guest & typeof slides;

const P = 'Sam Rivera';
const N = 'Ploy';

// Keyed by the exports, so a new text without a line here fails the type check. Beside each, its English.
const TEXTS: Record<keyof Texts, [Say, string]> = {
  quizName: [(t) => slides.quizName(t), 'Quiz'],
  pickOneKicker: [(t) => slides.pickOneKicker(t), 'Quiz · Pick one'],
  trueFalseKicker: [(t) => slides.trueFalseKicker(t), 'Quiz · True or false'],
  leaderboardKicker: [(t) => slides.leaderboardKicker(t), 'Quiz · Leaderboard'],
  winnersKicker: [(t) => slides.winnersKicker(t), 'Quiz · The winners'],
  trueAnswer: [(t) => slides.trueAnswer(t), 'True'],
  falseAnswer: [(t) => slides.falseAnswer(t), 'False'],
  questionsWord: [(t) => slides.questionsWord(t, 3), 'questions'],
  forEachOne: [(t) => slides.forEachOne(t), 'for each one'],
  rightAndFast: [(t) => slides.rightAndFast(t), 'Right and fast'],
  rightIsEnough: [(t) => slides.rightIsEnough(t), 'Right is enough'],
  speedRule: [(t) => slides.speedRule(t, 1000), 'Up to 1,000 points, falling to 0 at the limit'],
  accuracyRule: [
    (t) => slides.accuracyRule(t, 1000),
    '1,000 points for a right answer. Time only splits ties',
  ],
  namesShowHere: [(t) => slides.namesShowHere(t), 'Names show here as people choose them'],
  andMore: [(t) => slides.andMore(t, 17), 'and 17 more'],
  joinedCount: [(t) => slides.joinedCount(t, 41), '41 joined'],
  getReady: [(t) => slides.getReady(t), 'Get ready'],
  answersAppear: [(t) => slides.answersAppear(t), 'The answers appear with the clock'],
  questionWaiting: [
    (t) => slides.questionWaiting(t, P),
    'The question starts when Sam Rivera is ready',
  ],
  answerShowsLater: [
    (t) => slides.answerShowsLater(t, P),
    'The answer shows when Sam Rivera reveals it',
  ],
  openState: [(t) => slides.openState(t), 'Open'],
  closedState: [(t) => slides.closedState(t), 'Closed'],
  correctTag: [(t) => slides.correctTag(t), 'Correct'],
  gotItRight: [(t) => slides.gotItRight(t, 1, 31), '1 of 31 got it right'],
  wholeNumber: [(t) => slides.wholeNumber(t, 1744), '1,744'],
  afterQuestion: [(t) => slides.afterQuestion(t, 2, 3), 'After question 2 of 3'],
  biggestClimb: [(t) => slides.biggestClimb(t), 'Biggest climb'],
  ownPlaceOnPhone: [(t) => slides.ownPlaceOnPhone(t), 'Your own place is on your phone'],
  secondsTaken: [(t) => slides.secondsTaken(t, 12), '12.0 s'],
  andTheWinners: [(t) => slides.andTheWinners(t), 'And the winners are…'],
  oneWinner: [(t) => slides.oneWinner(t, N), 'Ploy wins'],
  twoWinners: [(t) => slides.twoWinners(t, N, 'Noor'), 'Ploy and Noor win'],
  shareFirstPlace: [(t) => slides.shareFirstPlace(t, 3), '3 people share first place'],
  nobodyScored: [(t) => slides.nobodyScored(t), 'Nobody scored this time'],
  pointsTotal: [(t) => slides.pointsTotal(t, 2614), '2,614 points'],
  rightInTime: [(t) => slides.rightInTime(t, 3, 14.25), '3 right in 14.3 s'],
  podiumPoints: [(t) => slides.podiumPoints(t, 1, N, 2614), '1st place: Ploy, 2,614 points'],
  podiumTimed: [(t) => slides.podiumTimed(t, 2, N, 3, 14), '2nd place: Ploy, 3 right in 14.0 s'],
  podiumHidden: [(t) => slides.podiumHidden(t, 3), '3rd place, not revealed yet'],
  podiumEmpty: [(t) => slides.podiumEmpty(t, 3), '3rd place: nobody'],
  secondsLeft: [(t) => slides.secondsLeft(t, 14), '14 s'],
  ringLabel: [(t) => slides.ringLabel(t, 14), '14 seconds left'],
  tenSecondsLeft: [(t) => guest.tenSecondsLeft(t), '10 seconds left'],
  lateAnswer: [
    (t) => guest.lateAnswer(t),
    'Your answer arrived after time ran out, so it doesn’t count.',
  ],
  offlineWithLimit: [
    (t) => guest.offlineWithLimit(t),
    'You’re offline. Your answer counts only if it arrives before time runs out.',
  ],
  quizOpenedOnSlideTab: [
    (t) => guest.quizOpenedOnSlideTab(t),
    'A quiz just opened. It is on the Slide tab.',
  ],
  switchedToQuiz: [(t) => guest.switchedToQuiz(t), 'A quiz just opened. Showing the Slide tab.'],
  goToQuiz: [(t) => guest.goToQuiz(t), 'Go to quiz'],
  quizOpenLabel: [(t) => guest.quizOpenLabel(t), 'A quiz is open'],
  quizOpenChip: [(t) => guest.quizOpenChip(t), 'Quiz open · turn upright to answer'],
  pickNameHeading: [(t) => guest.pickNameHeading(t), 'Pick a name for the quiz'],
  keptNote: [
    (t) => guest.keptNote(t, P),
    'Sam Rivera can see what you answer, and it’s kept with this session.',
  ],
  nameHint: [
    (t) => guest.nameHint(t, P),
    'Everyone in the room can see it. Up to 20 characters. Sam Rivera can see what you answer, and it’s kept with this session.',
  ],
  nameBoxLabel: [(t) => guest.nameBoxLabel(t), 'Your name in the quiz'],
  suggestAnother: [(t) => guest.suggestAnother(t), 'Suggest another'],
  playAs: [(t) => guest.playAs(t, N), 'Play as Ploy'],
  playingAsLead: [(t) => guest.playingAsLead(t), 'You’re playing as'],
  playingAs: [(t) => guest.playingAs(t, N), 'You’re playing as Ploy'],
  startsWhenReady: [
    (t) => guest.startsWhenReady(t, P),
    'The first question starts when Sam Rivera is ready.',
  ],
  changeMyName: [(t) => guest.changeMyName(t), 'Change my name'],
  joinedDuring: [
    (t) => guest.joinedDuring(t, 2),
    'You joined during question 2, so you can still earn points from here on.',
  ],
  renamedNotice: [
    (t) => guest.renamedNotice(t, P, N),
    'Sam Rivera changed your name to Ploy. Your points stay with you.',
  ],
  renamedLead: [(t) => guest.renamedLead(t, P), 'Sam Rivera changed your name to'],
  pointsStay: [(t) => guest.pointsStay(t), 'Your points stay with you.'],
  pickAnotherName: [(t) => guest.pickAnotherName(t), 'Pick another name'],
  willStartClock: [(t) => guest.willStartClock(t, P), 'Sam Rivera will start the clock.'],
  answerLabel: [(t) => guest.answerLabel(t, 'B', 'Roll it back'), 'B: Roll it back'],
  firstTapCounts: [
    (t) => guest.firstTapCounts(t, P, true),
    'Your first tap counts. Sam Rivera can see it. Time only splits ties.',
  ],
  sending: [(t) => guest.sending(t), 'Sending…'],
  answerSent: [(t) => guest.answerSent(t), 'Answer sent'],
  answeredAfter: [(t) => guest.answeredAfter(t, 4.2), 'after 4.2 s'],
  tapAgain: [(t) => guest.tapAgain(t), 'That didn’t send. Tap again.'],
  closedAnswered: [
    (t) => guest.closedAnswered(t, P),
    'Question closed. Sam Rivera will show the answer.',
  ],
  closedNotAnswered: [
    (t) => guest.closedNotAnswered(t),
    'Question closed. You didn’t send an answer.',
  ],
  youTag: [(t) => guest.youTag(t), 'You'],
  youGotIt: [(t) => guest.youGotIt(t, 1240, 1, 39), 'You got it. +1,240 points. You’re 1st of 39.'],
  notThisTime: [(t) => guest.notThisTime(t, 2, 39), 'Not this time. You’re 2nd of 39.'],
  noAnswerNoPoints: [
    (t) => guest.noAnswerNoPoints(t, 31, 39),
    'No answer, so no points. You’re 31st of 39.',
  ],
  leaderboardHeading: [(t) => guest.leaderboardHeading(t), 'Leaderboard'],
  finalResultHeading: [(t) => guest.finalResultHeading(t), 'Final result'],
  ordinalPlace: [(t) => guest.ordinalPlace(t, 1), '1st'],
  ofPlayersWithPoints: [(t) => guest.ofPlayersWithPoints(t, 1039, 2614), 'of 1,039 · 2,614 points'],
  movedUp: [(t) => guest.movedUp(t, 3), 'Up 3 since the last question'],
  movedDown: [(t) => guest.movedDown(t, 1), 'Down 1 since the last question'],
  samePlace: [(t) => guest.samePlace(t), 'Same place as before'],
  lookUp: [(t) => guest.lookUp(t), 'Look up'],
  revealingWinners: [
    (t) => guest.revealingWinners(t, P),
    'Sam Rivera is revealing the winners. Your place shows here straight after.',
  ],
  rightOf: [(t) => guest.rightOf(t, 2, 3), '2 of 3 right'],
  rightOfInTime: [(t) => guest.rightOfInTime(t, 2, 3, 20.5), '2 of 3 right in 20.5 s'],
  youWon: [(t) => guest.youWon(t), 'You won. Take a bow.'],
  unreachable: [
    (t) => guest.unreachable(t),
    'Your phone couldn’t reach the talk. Check your connection, then try again.',
  ],
  quizRefusal: [
    (t) => guest.quizRefusal(t, 'name', 'name_taken', { name: N, suggestion: 'Ploy 2' }),
    'Ploy is taken. How about Ploy 2?',
  ],
};

// Said the same as in English, because the language writes it that way: a number, a word it shares, a pattern.
const SAME_AS_ENGLISH: Record<'de' | 'ja' | 'th', (keyof Texts)[]> = {
  de: ['quizName', 'secondsLeft', 'answerLabel'],
  ja: ['wholeNumber'],
  th: ['answerLabel', 'wholeNumber'],
};

describe('quiz texts', () => {
  test('Texts_WhenEnglish_ShouldSayEachLine', () => {
    const { t } = createI18n('en');
    for (const [name, [say, english]] of Object.entries(TEXTS)) expect(say(t), name).toBe(english);
  });

  test.each(['de', 'ja', 'th'] as const)(
    'Texts_WhenLanguageIs_%s_ShouldSayNothingInEnglish',
    (language) => {
      const { t } = createI18n(language);
      const english = Object.entries(TEXTS)
        .filter(([, [say, text]]) => say(t) === text)
        .map(([name]) => name);
      expect(english.sort()).toEqual([...SAME_AS_ENGLISH[language]].sort());
    },
  );

  const PLACES = [1, 2, 3, 11, 21, 112];
  test.each([
    ['en', ['1st', '2nd', '3rd', '11th', '21st', '112th']],
    ['de', ['1.', '2.', '3.', '11.', '21.', '112.']],
    ['ja', ['1位', '2位', '3位', '11位', '21位', '112位']],
    ['th', ['ที่ 1', 'ที่ 2', 'ที่ 3', 'ที่ 11', 'ที่ 21', 'ที่ 112']],
  ] as const)('OrdinalPlace_WhenLanguageIs_%s_ShouldWriteThePlace', (language, expected) => {
    const { t } = createI18n(language);
    expect(PLACES.map((place) => guest.ordinalPlace(t, place))).toEqual(expected);
  });

  test.each([
    ['en', 'You got it. +1,240 points. You’re 21st of 1,039.'],
    ['de', 'Richtig. +1.240 Punkte. Sie sind auf Platz 21 von 1.039.'],
    ['ja', '正解です！+1,240点。1,039人中21位です。'],
    ['th', 'ตอบถูก +1,240 คะแนน คุณอยู่อันดับที่ 21 จาก 1,039 คน'],
  ] as const)('YouGotIt_WhenLanguageIs_%s_ShouldWritePointsAndPlace', (language, expected) => {
    expect(guest.youGotIt(createI18n(language).t, 1240, 21, 1039)).toBe(expected);
  });

  test.each(['de', 'ja', 'th'] as const)(
    'RenamedNotice_WhenNamesAreInOtherScripts_%s_ShouldKeepThemWhole',
    (language) => {
      const said = guest.renamedNotice(createI18n(language).t, 'سام', 'สมชาย');
      expect(said).toContain('سام');
      expect(said).toContain('สมชาย');
    },
  );

  test.each([
    ['name', 'name_required', 'Type a name first.'],
    ['name', 'name_too_long', 'A name can be at most 20 characters.'],
    ['name', 'name_refused', 'Please pick another name. This one can’t go on the big screen.'],
    ['name', 'too_many_attempts', 'You’re sending too fast. Wait a moment and try again.'],
    ['name', 'no_session', 'This talk isn’t live any more.'],
    ['name', 'something_new', 'Something went wrong on our side. Try again in a moment.'],
    ['answer', 'too_many_attempts', 'That didn’t send. Tap again.'],
    ['answer', 'too_many_answers', 'That didn’t send. Tap again.'],
    ['answer', 'no_session', 'This talk isn’t live any more.'],
    [
      'answer',
      'no_guest',
      'Your browser isn’t keeping this site’s cookie. Allow cookies for this site, then reload the page.',
    ],
  ] as const)('QuizRefusal_When_%s_Refused_%s_ShouldSayWhy', (on, code, expected) => {
    const { t } = createI18n('en');
    const taken = { name: N, suggestion: 'Ploy 2' };
    expect(
      on === 'name' ? guest.quizRefusal(t, on, code, taken) : guest.quizRefusal(t, on, code),
    ).toBe(expected);
  });

  test('QuizRefusal_WhenNameRefusedWithoutTheName_ShouldNotTypeCheck', () => {
    const forgot = (t: TFunction) =>
      // @ts-expect-error name_taken can't be said without the name and the suggestion.
      guest.quizRefusal(t, 'name', 'name_taken');
    expect(forgot).toBeTypeOf('function');
  });

  test('GermanPlace_WhenInASentence_ShouldHaveNoDotAfterTheNumber', () => {
    const { t } = createI18n('de');
    expect(guest.notThisTime(t, 2, 39)).toBe('Diesmal nicht. Sie sind auf Platz 2 von 39.');
    expect(guest.noAnswerNoPoints(t, 3, 39)).toBe(
      'Keine Antwort, also keine Punkte. Sie sind auf Platz 3 von 39.',
    );
    expect(slides.podiumEmpty(t, 1)).toBe('Platz 1: niemand');
    expect(slides.podiumHidden(t, 1)).toBe('Platz 1, noch nicht aufgedeckt');
    expect(guest.ordinalPlace(t, 1)).toBe('1.');
  });

  test.each([
    ['es', '1 correcta en 4,0 s', 'Aciertos: 1 de 3', 'Puesto 1: nadie'],
    ['fr', '1 juste en 4,0 s', 'Bonnes réponses : 1 sur 3', '1re place : personne'],
    ['it', '1 giusta in 4,0 s', 'Risposte giuste: 1 su 3', '1º posto: nessuno'],
    ['pt', '1 certa em 4,0 s', 'Acertos: 1 de 3', '1º lugar: ninguém'],
  ] as const)('RightAnswers_WhenOneIn_%s_ShouldBeSingular', (language, timed, ofThree, place) => {
    const { t } = createI18n(language);
    expect(slides.rightInTime(t, 1, 4)).toBe(timed);
    expect(guest.rightOf(t, 1, 3)).toBe(ofThree);
    expect(slides.podiumEmpty(t, 1)).toBe(place);
  });

  const count = (language: UiLanguage, Count: ComponentType<{ count: number }>, n: number) =>
    renderToStaticMarkup(
      createElement(I18nProvider, {
        ui: language,
        children: createElement(Count, { count: n }),
      }),
    );

  test.each([
    ['en', ['<b>38</b> ready', '<b>39</b> playing', '<b>1</b> played']],
    ['de', ['<b>38</b> bereit', '<b>39</b> spielen mit', '<b>1</b> hat mitgespielt']],
    ['ja', ['準備完了 <b>38</b>人', '参加者 <b>39</b>人', '<b>1</b>人が参加しました']],
    ['th', ['พร้อมแล้ว <b>38</b> คน', 'กำลังเล่น <b>39</b> คน', 'เล่นแล้ว <b>1</b> คน']],
  ] as const)('QuizCounts_WhenLanguageIs_%s_ShouldBoldTheNumber', (language, expected) => {
    expect([
      count(language, ReadyCount, 38),
      count(language, PlayingCount, 39),
      count(language, PlayedCount, 1),
    ]).toEqual(expected);
  });
});
