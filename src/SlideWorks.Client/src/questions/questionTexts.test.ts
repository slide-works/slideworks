import { createI18n, UI_LANGUAGES, type TFunction, type UiLanguage } from '@slideworks/core/i18n';
import { describe, expect, test } from 'vitest';
import * as guest from './guest/texts';
import * as slides from './slides/texts';

// The longest a deck or a room can make each value: C1's text lengths, C3's counts.
const ITEM = 'x'.repeat(80);
const QUESTION = 'q'.repeat(120);
const NAME = 'Alexandria-Mira Okafor-Rivera';
const MANY = 1_000_000;
const BILLION = 1_000_000_000;
const AXIS = 'y'.repeat(24);
const AXES = [AXIS, AXIS] as const;

type Say = (t: TFunction) => string;

const SLIDE: Record<keyof typeof slides, Say> = {
  scalesKicker: (t) => slides.scalesKicker(t, 1, 10),
  rankingKicker: slides.rankingKicker,
  findWinnerKicker: slides.findWinnerKicker,
  pointsKicker: slides.pointsKicker,
  quadraticKicker: slides.quadraticKicker,
  gridKicker: slides.gridKicker,
  guessKicker: slides.guessKicker,
  pinKicker: slides.pinKicker,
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
  gridNote: slides.gridNote,
  ideaPlaceLabel: (t) => slides.ideaPlaceLabel(t, ITEM, { across: 100, up: 100 }, AXES, AXES),
  guessOnPhone: (t) => slides.guessOnPhone(t, 0, BILLION),
  middleGuess: (t) => slides.middleGuess(t, BILLION),
  realNumber: slides.realNumber,
  pinCount: (t) => slides.pinCount(t, MANY),
  busiestPart: (t) => slides.busiestPart(t, 'bottomRight'),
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
  answeredElsewhere: guest.answeredElsewhere,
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
  placedProgress: (t) => guest.placedProgress(t, 8, 8),
  ideaOfTotal: (t) => guest.ideaOfTotal(t, 8, 8),
  guessHint: (t) => guest.guessHint(t, 0, BILLION),
  tapToPin: guest.tapToPin,
  dragPin: guest.dragPin,
  realNumberIs: guest.realNumberIs,
  guessShown: (t) => guest.guessShown(t, BILLION, BILLION, { further: MANY, others: MANY + 1 }),
  placeItemLabel: (t) => guest.placeItemLabel(t, ITEM),
  previousIdeaLabel: guest.previousIdeaLabel,
  nextIdeaLabel: guest.nextIdeaLabel,
  dropPinLabel: guest.dropPinLabel,
  axisLabel: (t) => guest.axisLabel(t, AXIS, AXIS),
  acrossLabel: guest.acrossLabel,
  downLabel: guest.downLabel,
  sliderValue: (t) => guest.sliderValue(t, 100),
  notPlaced: guest.notPlaced,
  guessFieldLabel: guest.guessFieldLabel,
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
      'gridKicker',
      'guessKicker',
      'pinKicker',
    ] as const;
    for (const language of UI_LANGUAGES)
      for (const name of kickers)
        expect(say(language, SLIDE[name]).length, `${language} ${name}`).toBeLessThanOrEqual(28);
  });

  test.each([
    [0, 0, 'Nobody else answered.'],
    [0, 1, 'The one other answer wasn’t further off.'],
    [1, 1, 'The one other answer was further off.'],
    [0, 38, 'None of the other 38 were further off.'],
    [1, 38, '1 of the other 38 was further off.'],
    [12, 38, '12 of the other 38 were further off.'],
    [38, 38, 'All of the other 38 were further off.'],
  ])('GuessShown_WhenOthersAnswered_ShouldSayHowTheyDid (%i of %i)', (further, others, rest) => {
    const shown = say('en', (t) => guest.guessShown(t, 180, 32, { further, others }));

    expect(shown).toBe(`You said 180, which is 32 away. ${rest}`);
  });

  test('GuessShown_WhenExactOrNotYetCounted_ShouldSayOnlyTheGuess', () => {
    const exact = say('en', (t) => guest.guessShown(t, 212, 0, { further: 38, others: 38 }));
    const uncounted = say('en', (t) => guest.guessShown(t, 180, 32));

    expect(exact).toBe('You said 212. That’s it.');
    expect(uncounted).toBe('You said 180, which is 32 away.');
  });

  test.each([
    [0, 0],
    [0, 1],
    [1, 1],
    [0, 38],
    [1, 38],
    [12, 38],
    [38, 38],
  ])('GuessShown_WhenTranslated_ShouldFormatWholeInEveryLanguage (%i of %i)', (further, others) => {
    for (const language of UI_LANGUAGES) {
      const shown = say(language, (t) => guest.guessShown(t, 180, 32, { further, others }));

      expect(shown, language).toMatch(/180.*32/);
      expect(shown, language).not.toMatch(/[{}#]|undefined|NaN/);
      // Where both counts are told apart, a branch that drops one is seen: the catalogue check compares names over all
      // of a message's branches together.
      if (others === 38 && (further === 1 || further === 12))
        expect(shown.match(/\d+/g)?.map(Number).sort(), language).toEqual(
          [180, 32, further, others].sort(),
        );
    }
  });

  test('AxisTexts_WhenGivenFourLabels_ShouldKeepEachInItsPlace', () => {
    const x = ['Cheap', 'Costly'] as const;
    const y = ['Minor', 'Major'] as const;

    const place = say('en', (t) =>
      slides.ideaPlaceLabel(t, 'Dark mode', { across: 30, up: 70 }, x, y),
    );
    const axis = say('en', (t) => guest.axisLabel(t, ...x));

    expect(place).toBe('Dark mode: 30 of 100 from Cheap to Costly, 70 of 100 from Minor to Major');
    expect(axis).toBe('From Cheap to Costly');
  });

  test.each([
    ['en', '1,000,000,000'],
    ['de', '1.000.000.000'],
    ['ja', '1,000,000,000'],
  ] as const)('Numbers_WhenABillion_ShouldBeGroupedForTheReader (%s)', (language, billion) => {
    expect(say(language, (t) => slides.middleGuess(t, BILLION))).toContain(billion);
    expect(say(language, (t) => slides.guessOnPhone(t, 0, BILLION))).toContain(billion);
    expect(say(language, (t) => guest.guessHint(t, 0, BILLION))).toContain(billion);
    expect(say(language, (t) => guest.guessShown(t, BILLION, 1))).toContain(billion);
  });

  test('BusiestPart_WhenGivenEachRegion_ShouldNameNineDifferentOnes', () => {
    const regions: slides.PinRegion[] = [
      'topLeft',
      'top',
      'topRight',
      'left',
      'middle',
      'right',
      'bottomLeft',
      'bottom',
      'bottomRight',
    ];
    for (const language of UI_LANGUAGES) {
      const named = regions.map((region) => say(language, (t) => slides.busiestPart(t, region)));

      expect(new Set(named).size, language).toBe(9);
    }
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
