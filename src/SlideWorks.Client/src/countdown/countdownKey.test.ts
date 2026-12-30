import { describe, expect, test } from 'vitest';
import { countdownKey } from './countdownKey';
import { phaseOf } from './phase';
import type { Countdown, SlideTimer } from './types';

const KEY = 'aaaa';
const OTHER = 'bbbb';

const timer = (key: string): SlideTimer => ({ key, limitMs: 240_000, warnMs: 60_000 });
// Slide 5 has no timer.
const slides = [
  { number: 5 },
  { number: 8, timer: timer(KEY) },
  { number: 9, timer: timer(OTHER) },
];

const countdown = (state: Countdown['state']): Countdown => ({
  key: KEY,
  state,
  limitMs: 240_000,
  setMs: 240_000,
  warnMs: 60_000,
});

const press = (c: Countdown | null, leftMs: number | null, slide: number) =>
  countdownKey({
    countdown: c,
    phase: c && leftMs !== null ? phaseOf(c, leftMs) : null,
    leftMs,
    slides,
    slide,
  });

describe('countdownKey', () => {
  test('CountdownKey_WhenReady_ShouldStart', () => {
    expect(press(countdown('ready'), 240_000, 8)).toStrictEqual({ command: 'start', key: KEY });
  });

  test('CountdownKey_WhenPaused_ShouldStart', () => {
    expect(press(countdown('paused'), 90_000, 8)).toStrictEqual({ command: 'start', key: KEY });
  });

  test.each([
    ['running', 90_000],
    ['in its last minute', 30_000],
  ])('CountdownKey_When_%s_ShouldPause', (_, leftMs) => {
    expect(press(countdown('running'), leftMs, 8)).toStrictEqual({ command: 'pause', key: KEY });
  });

  test('CountdownKey_WhenTimeIsUp_ShouldSendNothing', () => {
    expect(press(countdown('running'), 0, 8)).toBeNull();
  });

  test('CountdownKey_WhenTheSlideHasATimerAndThereIsNoCountdown_ShouldStartIt', () => {
    expect(press(null, null, 9)).toStrictEqual({ command: 'start', key: OTHER });
  });

  test('CountdownKey_WhenAnotherSlidesIsOnlyReady_ShouldStartThisSlides', () => {
    expect(press(countdown('ready'), 240_000, 9)).toStrictEqual({ command: 'start', key: OTHER });
  });

  test.each([5, 9])(
    'CountdownKey_WhenAnotherSlidesRunsAndSlide_%i_Shows_ShouldPauseThatOne',
    (slide) => {
      expect(press(countdown('running'), 90_000, slide)).toStrictEqual({
        command: 'pause',
        key: KEY,
      });
    },
  );

  test('CountdownKey_WhenAnotherSlidesIsPausedAndThisSlideHasATimer_ShouldResumeThatOne', () => {
    expect(press(countdown('paused'), 90_000, 9)).toStrictEqual({ command: 'start', key: KEY });
  });

  test.each([
    ['running', 'pause'],
    ['paused', 'start'],
  ] as const)('CountdownKey_WhenPastTheEndAnd_%s_ShouldSend_%s', (state, command) => {
    expect(press(countdown(state), 90_000, 10)).toStrictEqual({ command, key: KEY });
  });

  test('CountdownKey_WhenPastTheEndWithNothingStarted_ShouldSendNothing', () => {
    expect(press(countdown('ready'), 240_000, 10)).toBeNull();
    expect(press(null, null, 10)).toBeNull();
  });

  test('CountdownKey_WhenAnotherSlidesIsUp_ShouldSendNothing', () => {
    expect(press(countdown('running'), 0, 9)).toBeNull();
  });

  test('CountdownKey_WhenThereIsNoPanel_ShouldSendNothing', () => {
    expect(press(null, null, 5)).toBeNull();
    expect(press(countdown('ready'), 240_000, 5)).toBeNull();
  });
});
