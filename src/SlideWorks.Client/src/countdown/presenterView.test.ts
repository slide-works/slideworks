import { describe, expect, test } from 'vitest';
import { phaseOf } from './phase';
import { presenterView, type PresenterInput } from './presenterView';
import type { Countdown, CountdownCommand, SlideTimer } from './types';

const KEY = 'aaaa';
const OTHER = 'bbbb';
const MIN = 60_000;

const timer = (over: Partial<SlideTimer> = {}): SlideTimer => ({
  key: KEY,
  limitMs: 25 * MIN,
  warnMs: MIN,
  label: 'Lab 1',
  chime: false,
  start: 'onArrival',
  ...over,
});
const second = timer({ key: OTHER, limitMs: 4 * MIN, label: 'Scorecards' });

// Slide 8 has Lab 1, slide 9 its own timer, slide 5 none.
const slides = [{ number: 5 }, { number: 8, timer: timer() }, { number: 9, timer: second }];

const countdown = (over: Partial<Countdown> = {}): Countdown => ({
  key: KEY,
  state: 'running',
  limitMs: 25 * MIN,
  setMs: 25 * MIN,
  warnMs: MIN,
  label: 'Lab 1',
  chime: false,
  ...over,
});

const input = (
  c: Countdown | null,
  leftMs: number | null,
  slide: number,
  list: PresenterInput['slides'] = slides,
): PresenterInput => ({
  countdown: c,
  phase: c && leftMs !== null ? phaseOf(c, leftMs) : null,
  leftMs,
  slides: list,
  slide,
});

const view = (...args: Parameters<typeof input>) => presenterView(input(...args));

const b = (command: CountdownCommand, label: string, key = KEY, enabled = true) => ({
  command,
  key,
  label,
  enabled,
});
const minutes = (key = KEY) => [b('subtract', '− 1 min', key), b('add', '+ 1 min', key)];
const readyButtons = (key = KEY) => [b('start', 'Start', key), ...minutes(key)];
const runningButtons = [b('pause', 'Pause'), ...minutes(), b('reset', 'Reset')];

const LEFT = 18 * MIN + 42_000;
const running = {
  chip: 'Running',
  right: 'Lab 1 · 25 min',
  time: '18:42',
  under: 'of 25 min',
  buttons: runningButtons,
};
const fromSlide = {
  chip: 'Ready',
  right: 'Lab 1 · 25 min',
  time: '25:00',
  under: 'from the slide',
  buttons: readyButtons(),
};
const elsewhere = {
  ...running,
  right: 'Lab 1 · on slide 8',
  note: 'The room doesn’t see it here',
};

describe('presenterView, row by row', () => {
  test('PresenterView_WhenNoCountdownAndTheSlideHasATimer_ShouldOfferStart', () => {
    expect(view(null, null, 8)).toStrictEqual(fromSlide);
  });

  test('PresenterView_WhenAnotherSlidesCountdownIsOnlyReady_ShouldOfferThisSlidesStart', () => {
    expect(view(countdown({ state: 'ready' }), 25 * MIN, 9)).toStrictEqual({
      chip: 'Ready',
      right: 'Scorecards · 4 min',
      time: '4:00',
      under: 'from the slide',
      buttons: readyButtons(OTHER),
    });
  });

  test('PresenterView_WhenReadyOnItsOwnSlide_ShouldSayFromTheSlide', () => {
    expect(view(countdown({ state: 'ready' }), 25 * MIN, 8)).toStrictEqual(fromSlide);
  });

  test('PresenterView_WhenReadyAndAMinuteWasAdded_ShouldSayOfTheNewLength', () => {
    const changed = countdown({ state: 'ready', limitMs: 26 * MIN });

    expect(view(changed, 26 * MIN, 8)).toStrictEqual({
      ...fromSlide,
      time: '26:00',
      under: 'of 26 min',
    });
  });

  test('PresenterView_WhenRunning_ShouldOfferPauseAndReset', () => {
    expect(view(countdown(), LEFT, 8)).toStrictEqual(running);
  });

  test('PresenterView_WhenPaused_ShouldOfferResume', () => {
    expect(view(countdown({ state: 'paused' }), 12 * MIN + 8000, 8)).toStrictEqual({
      ...running,
      chip: 'Paused',
      time: '12:08',
      buttons: [b('start', 'Resume'), ...minutes(), b('reset', 'Reset')],
    });
  });

  test('PresenterView_WhenInItsLastMinute_ShouldSaySoWithTheRunningButtons', () => {
    expect(view(countdown(), 47_000, 8)).toStrictEqual({
      ...running,
      chip: 'Last minute',
      time: '0:47',
      buttons: [
        b('pause', 'Pause'),
        b('subtract', '− 1 min', KEY, false),
        b('add', '+ 1 min'),
        b('reset', 'Reset'),
      ],
    });
  });

  test('PresenterView_WhenTimeIsUp_ShouldOfferAMinuteResetAndClear', () => {
    expect(view(countdown(), 0, 8)).toStrictEqual({
      ...running,
      chip: 'Time’s up',
      time: '0:00',
      buttons: [b('add', '+ 1 min'), b('reset', 'Reset'), b('clear', 'Clear')],
      note: 'The room sees “Time’s up”',
    });
  });

  test('PresenterView_WhenRunningAndAnotherSlideShows_ShouldSayTheRoomDoesNotSeeIt', () => {
    expect(view(countdown(), LEFT, 5)).toStrictEqual(elsewhere);
  });

  test('PresenterView_WhenPausedAndAnotherSlideShows_ShouldSayTheRoomDoesNotSeeIt', () => {
    expect(view(countdown({ state: 'paused' }), LEFT, 5)).toStrictEqual({
      ...elsewhere,
      chip: 'Paused',
      buttons: [b('start', 'Resume'), ...minutes(), b('reset', 'Reset')],
    });
  });

  test('PresenterView_WhenInTheLastMinuteAndAnotherSlideShows_ShouldSayTheRoomDoesNotSeeIt', () => {
    expect(view(countdown(), 61_000, 5)).toStrictEqual({ ...elsewhere, time: '1:01' });
    expect(view(countdown(), 60_000, 5)).toStrictEqual({
      ...elsewhere,
      chip: 'Last minute',
      time: '1:00',
      buttons: [
        b('pause', 'Pause'),
        b('subtract', '− 1 min', KEY, false),
        b('add', '+ 1 min'),
        b('reset', 'Reset'),
      ],
    });
  });

  test('PresenterView_WhenUpAndAnotherSlideShows_ShouldSayTheRoomDoesNotSeeIt', () => {
    expect(view(countdown(), 0, 5)).toStrictEqual({
      ...elsewhere,
      chip: 'Time’s up',
      time: '0:00',
      buttons: [b('add', '+ 1 min'), b('reset', 'Reset'), b('clear', 'Clear')],
    });
  });

  test('PresenterView_WhenTheSlideShowingHasItsOwnTimer_ShouldAskToEndTheFirst', () => {
    expect(view(countdown(), LEFT, 9)).toStrictEqual({
      ...elsewhere,
      waiting: {
        line: 'This slide has its own countdown, 4 min.',
        button: b('replace', 'End Lab 1 and start it', OTHER),
      },
    });
  });

  test.each([
    ['paused', countdown({ state: 'paused' }), LEFT],
    ['last', countdown(), 47_000],
    ['up', countdown(), 0],
  ])('PresenterView_WhenTheOtherIs_%s_ShouldStillAskToEndTheFirst', (_, c, leftMs) => {
    expect(view(c, leftMs, 9)?.waiting).toStrictEqual({
      line: 'This slide has its own countdown, 4 min.',
      button: b('replace', 'End Lab 1 and start it', OTHER),
    });
  });

  test('PresenterView_WhenReadyElsewhereOnASlideWithoutATimer_ShouldShowNoPanel', () => {
    expect(view(countdown({ state: 'ready' }), 25 * MIN, 5)).toBeNull();
  });

  test('PresenterView_WhenThereIsNothing_ShouldShowNoPanel', () => {
    expect(view(null, null, 5)).toBeNull();
  });
});

describe('presenterView, the harder cases', () => {
  test.each([
    [60_000, false],
    [61_000, true],
  ])('PresenterView_When_%i_MsLeft_ShouldEnableTakingAMinute_%s', (leftMs, enabled) => {
    const takes = view(countdown({ state: 'paused' }), leftMs, 8)?.buttons[1];

    expect(takes).toStrictEqual(b('subtract', '− 1 min', KEY, enabled));
  });

  test.each([
    [MIN, 'Last minute'],
    [5 * MIN, 'Last 5 minutes'],
    [10_000, 'Last 10 seconds'],
    [90_000, 'Last 90 seconds'],
  ])('PresenterView_WhenItWarnsAt_%i_Ms_ShouldSay_%s', (warnMs, chip) => {
    expect(view(countdown({ warnMs }), warnMs, 8)?.chip).toBe(chip);
  });

  test('PresenterView_WhenThereIsNoLabel_ShouldGiveOnlyTheLength', () => {
    const list = [{ number: 8, timer: timer({ label: undefined }) }];

    expect(view(null, null, 8, list)).toStrictEqual({ ...fromSlide, right: '25 min' });
    expect(view(countdown({ label: undefined }), LEFT, 8, list)).toStrictEqual({
      ...running,
      right: '25 min',
    });
  });

  test('PresenterView_WhenUnlabelledAndAnotherSlideWaits_ShouldEndTheFirst', () => {
    expect(view(countdown({ label: undefined }), LEFT, 9)).toStrictEqual({
      ...elsewhere,
      right: 'on slide 8',
      waiting: {
        line: 'This slide has its own countdown, 4 min.',
        button: b('replace', 'End the first and start it', OTHER),
      },
    });
  });

  test('PresenterView_WhenItsSlideWasDeleted_ShouldGiveNoSlideNumber', () => {
    expect(view(countdown(), LEFT, 5, [{ number: 5 }])).toStrictEqual({
      ...elsewhere,
      right: 'Lab 1 · 25 min',
    });
  });

  test('PresenterView_WhenNoSlidesAreLoaded_ShouldKeepOnlyAStartedCountdown', () => {
    expect(view(countdown(), LEFT, 8, [])).toStrictEqual(running);
    expect(view(countdown({ state: 'ready' }), 25 * MIN, 8, [])).toBeNull();
    expect(view(null, null, 1, [])).toBeNull();
  });

  // Slides removed while live leave the number on screen past the end of the deck.
  const pastTheEnd = { ...running, right: 'Lab 1 · on slide 8' };

  test.each([
    ['running', countdown(), LEFT, pastTheEnd],
    [
      'paused',
      countdown({ state: 'paused' }),
      LEFT,
      {
        ...pastTheEnd,
        chip: 'Paused',
        buttons: [b('start', 'Resume'), ...minutes(), b('reset', 'Reset')],
      },
    ],
    [
      'last',
      countdown(),
      47_000,
      {
        ...pastTheEnd,
        chip: 'Last minute',
        time: '0:47',
        buttons: [
          b('pause', 'Pause'),
          b('subtract', '− 1 min', KEY, false),
          b('add', '+ 1 min'),
          b('reset', 'Reset'),
        ],
      },
    ],
    [
      'up',
      countdown(),
      0,
      {
        ...pastTheEnd,
        chip: 'Time’s up',
        time: '0:00',
        buttons: [b('add', '+ 1 min'), b('reset', 'Reset'), b('clear', 'Clear')],
      },
    ],
  ])(
    'PresenterView_WhenPastTheEndAnd_%s_ShouldSayNothingAboutTheRoom',
    (_, c, leftMs, expected) => {
      expect(view(c, leftMs, 10)).toStrictEqual(expected);
    },
  );

  test('PresenterView_WhenTheLastSlideAndItsTimerWereDeleted_ShouldGiveItsLength', () => {
    expect(view(countdown(), LEFT, 8, [{ number: 5 }])).toStrictEqual(running);
  });

  test('PresenterView_WhenPastTheEndWithNothingStarted_ShouldShowNoPanel', () => {
    expect(view(countdown({ state: 'ready' }), 25 * MIN, 10)).toBeNull();
    expect(view(null, null, 10)).toBeNull();
  });

  test('PresenterView_WhenTwoSlidesShareALabel_ShouldFindItsSlideByKey', () => {
    const list = [{ number: 3, timer: timer({ key: OTHER }) }, ...slides.slice(0, 2)];

    expect(view(countdown(), LEFT, 5, list)).toStrictEqual(elsewhere);
  });

  test('PresenterView_WhenTheSlidesTimerChangedSince_ShouldShowWhatTheCountdownWasGiven', () => {
    const list = [{ number: 8, timer: timer({ limitMs: 10 * MIN, label: 'Lab 2' }) }];

    expect(view(countdown(), LEFT, 8, list)).toStrictEqual(running);
  });
});

describe('presenterView, a chime that is blocked', () => {
  const line = 'The big screen can’t play the chime yet. Click on it once.';
  const blocked = (over: Partial<Countdown> = {}) => countdown({ soundBlocked: true, ...over });

  test.each([
    ['before the start', 'ready', LEFT, 8],
    ['while it runs', 'running', LEFT, 8],
    ['while it is paused', 'paused', LEFT, 8],
    ['in the last minute', 'running', 30_000, 8],
    ['on another slide', 'running', LEFT, 5],
  ] as const)('PresenterView_WhenBlocked_ShouldSaySo %s', (_, state, leftMs, slide) => {
    expect(view(blocked({ state }), leftMs, slide)?.sound).toBe(line);
  });

  test('PresenterView_WhenBlockedAtZero_ShouldNotSayIt', () => {
    expect(view(blocked(), 0, 8)?.sound).toBeUndefined();
  });

  test('PresenterView_WhenNotBlocked_ShouldNotSayIt', () => {
    expect(view(countdown(), LEFT, 8)?.sound).toBeUndefined();
  });
});
