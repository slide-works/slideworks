import { createI18n, UI_LANGUAGES, type TFunction, type UiLanguage } from '@slideworks/core/i18n';
import { describe, expect, test } from 'vitest';
import * as guest from './guest/texts';
import * as slides from './slides/texts';

// The longest a deck or a room can make each value: C1's text lengths, C3's counts.
const ITEM = 'x'.repeat(80);
const QUESTION = 'q'.repeat(120);
const NAME = 'Alexandria-Mira Okafor-Rivera';
const MANY = 1_000_000;

type Say = (t: TFunction) => string;

const SLIDE: Record<keyof typeof slides, Say> = {
  scalesKicker: (t) => slides.scalesKicker(t, 1, 10),
  rankingKicker: slides.rankingKicker,
  findWinnerKicker: slides.findWinnerKicker,
  pointsKicker: slides.pointsKicker,
  quadraticKicker: slides.quadraticKicker,
  notOpenState: slides.notOpenState,
  openState: slides.openState,
  closedState: slides.closedState,
  roundNumber: (t) => slides.roundNumber(t, 99),
  hiddenNote: slides.hiddenNote,
  averagePointsNote: slides.averagePointsNote,
  totalVotesNote: slides.totalVotesNote,
  tieNote: slides.tieNote,
  oneDecimal: (t) => slides.oneDecimal(t, 9.5),
  wholeNumber: (t) => slides.wholeNumber(t, MANY),
  averageScore: (t) => slides.averageScore(t, 4.5),
  averagePlace: (t) => slides.averagePlace(t, 7.5),
  firstChoices: slides.firstChoices,
  countHeading: (t) => slides.countHeading(t, 7),
  lastCount: slides.lastCount,
  outMark: slides.outMark,
  leadsMark: slides.leadsMark,
  winsMark: slides.winsMark,
  countNotShown: (t) => slides.countNotShown(t, 2),
  countsNotShown: (t) => slides.countsNotShown(t, 3, 6),
};

const CARD: Record<Exclude<keyof typeof guest, keyof typeof slides>, Say> = {
  privacyNote: (t) => guest.privacyNote(t, NAME),
  questionOpenChip: guest.questionOpenChip,
  openDotLabel: guest.openDotLabel,
  switchedToSlide: guest.switchedToSlide,
  openedOnSlideTab: guest.openedOnSlideTab,
  goToSlide: guest.goToSlide,
  notOpenYet: (t) => guest.notOpenYet(t, NAME),
  ratedProgress: (t) => guest.ratedProgress(t, 8, 8),
  tapFirstChoice: guest.tapFirstChoice,
  rankedProgress: (t) => guest.rankedProgress(t, 8, 8),
  pointsLeft: (t) => guest.pointsLeft(t, 100),
  useAllPoints: guest.useAllPoints,
  allPointsUsed: guest.allPointsUsed,
  voteCost: (t) => guest.voteCost(t, 100),
  yourIdeas: guest.yourIdeas,
  changeLater: guest.changeLater,
  sendAnswer: guest.sendAnswer,
  sendAnswerLabel: (t) => guest.sendAnswerLabel(t, QUESTION),
  sendingAnswer: guest.sendingAnswer,
  offlineKept: guest.offlineKept,
  questionChanged: (t) => guest.questionChanged(t, NAME),
  sendIt: guest.sendIt,
  sendItLabel: (t) => guest.sendItLabel(t, QUESTION),
  clear: guest.clear,
  clearLabel: (t) => guest.clearLabel(t, QUESTION),
  notSent: guest.notSent,
  somethingWrong: guest.somethingWrong,
  sendAgain: guest.sendAgain,
  sendAgainLabel: (t) => guest.sendAgainLabel(t, QUESTION),
  questionErrorText: (t) => guest.questionErrorText({ kind: 'refused', code: 'values: x' }, t),
  answerSent: guest.answerSent,
  answersSoFar: (t) => guest.answersSoFar(t, MANY),
  resultsLater: (t) => guest.resultsLater(t, NAME),
  changeAnswer: guest.changeAnswer,
  changeAnswerLabel: (t) => guest.changeAnswerLabel(t, QUESTION),
  canChangeNow: guest.canChangeNow,
  roomAverage: (t) => guest.roomAverage(t, 9.5),
  roomPoints: (t) => guest.roomPoints(t, MANY),
  roomPlace: (t) => guest.roomPlace(t, 8),
  questionClosed: guest.questionClosed,
  answersCount: (t) => guest.answersCount(t, MANY),
  unusedPoints: guest.unusedPoints,
  unfinished: guest.unfinished,
  neverSent: guest.neverSent,
  noAnswer: guest.noAnswer,
  joinedLate: guest.joinedLate,
  scoreLabel: (t) => guest.scoreLabel(t, 10, ITEM),
  rankedLabel: (t) => guest.rankedLabel(t, ITEM, 8),
  notRankedLabel: (t) => guest.notRankedLabel(t, ITEM),
  fiveMoreLabel: (t) => guest.fiveMoreLabel(t, ITEM),
  fiveFewerLabel: (t) => guest.fiveFewerLabel(t, ITEM),
  oneMoreVoteLabel: (t) => guest.oneMoreVoteLabel(t, ITEM),
  oneFewerVoteLabel: (t) => guest.oneFewerVoteLabel(t, ITEM),
};

// Messages that are only a number, which a language may write as English does.
const NUMBER_ONLY = ['oneDecimal', 'wholeNumber'];

const ALL = Object.entries({ ...SLIDE, ...CARD });
const say = (language: UiLanguage, text: Say) => text(createI18n(language).t);

describe('question texts', () => {
  test('Texts_WhenListed_ShouldCoverEveryExport', () => {
    expect(Object.keys(SLIDE).sort()).toEqual(Object.keys(slides).sort());
    expect(Object.keys({ ...SLIDE, ...CARD }).sort()).toEqual(
      Object.keys({ ...slides, ...guest }).sort(),
    );
  });

  test.each(['en', 'de', 'ja'] as const)(
    'Texts_WhenGivenLongestValues_ShouldFormatWhole (%s)',
    (language) => {
      for (const [name, text] of ALL) {
        const shown = say(language, text);
        expect(shown, name).not.toBe('');
        expect(shown, name).not.toMatch(/[{}#]|undefined|NaN/);
      }
    },
  );

  test.each(['de', 'ja'] as const)('Texts_WhenTranslated_ShouldNotShowEnglish (%s)', (language) => {
    const same = ALL.filter(
      ([name, text]) => !NUMBER_ONLY.includes(name) && say(language, text) === say('en', text),
    ).map(([name]) => name);
    expect(same).toEqual([]);
  });

  test('Numbers_WhenOneDecimal_ShouldUseTheReadersMark', () => {
    expect(say('en', (t) => slides.oneDecimal(t, 4))).toBe('4.0');
    expect(say('de', (t) => slides.oneDecimal(t, 3.7))).toBe('3,7');
    expect(say('de', (t) => slides.averagePlace(t, 2.5))).toBe('Ø 2,5');
    expect(say('de', (t) => guest.roomAverage(t, 3.7))).toBe('Raum 3,7');
    expect(say('de', (t) => guest.roomPoints(t, 40.6))).toBe('Raum 41');
  });

  test('Marks_WhenShownAfterAName_ShouldBringTheirSeparator', () => {
    const marks = [slides.outMark, slides.leadsMark, slides.winsMark];
    expect(marks.map((mark) => say('en', mark))).toEqual([' · out', ' · leads', ' · wins']);
    for (const language of UI_LANGUAGES)
      for (const mark of marks) expect(say(language, mark), language).toMatch(/^ · \S/);
  });

  test('Kickers_WhenTranslated_ShouldFitOneLine', () => {
    const kickers = [
      'scalesKicker',
      'rankingKicker',
      'findWinnerKicker',
      'pointsKicker',
      'quadraticKicker',
    ] as const;
    for (const language of UI_LANGUAGES)
      for (const name of kickers)
        expect(say(language, SLIDE[name]).length, `${language} ${name}`).toBeLessThanOrEqual(28);
  });

  test.each([
    ['values: expected 4 numbers', 'That answer doesn’t fit this question any more.'],
    ['values[2]: must be 1 to 5', 'That answer doesn’t fit this question any more.'],
    ['picks: required', 'That answer doesn’t fit this question any more.'],
    ['too_many_answers', 'You’ve changed your answer a lot'],
    ['too_many_attempts', 'Too many tries'],
    ['no_session', 'This talk isn’t live'],
    ['no_guest', 'Your browser isn’t keeping'],
    ['anything_else', 'Something went wrong on our side.'],
  ])('QuestionErrorText_WhenRefused_ShouldSayWhy (%s)', (code, start) => {
    const shown = say('en', (t) => guest.questionErrorText({ kind: 'refused', code }, t));

    expect(shown.startsWith(start), shown).toBe(true);
  });

  test('QuestionErrorText_WhenNeverRefused_ShouldNameTheQuestionNotThePoll', () => {
    expect(say('en', (t) => guest.questionErrorText({ kind: 'network' }, t))).toContain(
      'Your phone couldn’t reach the talk.',
    );
    expect(say('en', (t) => guest.questionErrorText({ kind: 'closedBeforeSent' }, t))).toBe(
      'The question closed before your answer could be sent.',
    );
  });
});
