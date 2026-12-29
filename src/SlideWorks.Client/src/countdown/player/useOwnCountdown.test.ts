import { describe, expect, it } from 'vitest';
import { slideTimer, runningWith, pausedWith } from '../../test-support/fixtures/countdown';
import type { SlideTimer } from '../types';
import {
  countdownKeyAt,
  NOTHING_OWN,
  ownCountdownReducer as reduce,
  type OwnState,
} from './useOwnCountdown';

const timer = (key: string, over: Partial<SlideTimer> = {}): SlideTimer => ({
  ...slideTimer(),
  key,
  limitMs: 120_000,
  ...over,
});
const slides = [
  { number: 1 },
  { number: 2, timer: timer('a') },
  { number: 3, timer: timer('b', { start: 'manual' }) },
  { number: 4, timer: timer('c') },
];

const arrive = (state: OwnState, number: number, now: number) =>
  reduce(state, { type: 'arrive', slide: slides[number - 1], now });
const press = (state: OwnState, slide: number, now: number) =>
  reduce(state, { type: 'press', slides, slide, now });

describe('ownCountdownReducer', () => {
  it('Arrive_WhenTheTimerStartsOnArrival_ShouldRunFromThatMomentAndMarkItUsed', () => {
    const state = arrive(NOTHING_OWN, 2, 500);

    expect(state.countdown).toEqual({
      key: 'a',
      state: 'running',
      limitMs: 120_000,
      setMs: 120_000,
      warnMs: 60_000,
      label: 'Lab 1',
      chime: false,
      clock: { closesAt: 120_500, limitMs: 120_000, now: 500, receivedAt: 500 },
    });
    expect([...state.used]).toEqual(['a']);
  });

  it('Arrive_WhenTheTimerIsManual_ShouldWaitAndUseNothing', () => {
    const state = arrive(NOTHING_OWN, 3, 0);

    expect(state.countdown).toMatchObject({ key: 'b', state: 'ready', leftMs: 120_000 });
    expect(state.used.size).toBe(0);
  });

  it('Arrive_WhenAnotherSlidesCountdownHasTimeLeft_ShouldLeaveIt', () => {
    const running = arrive(arrive(NOTHING_OWN, 2, 0), 4, 1000);
    const paused = arrive(press(arrive(NOTHING_OWN, 2, 0), 2, 500), 4, 1000);

    expect(running.countdown?.key).toBe('a');
    expect(paused.countdown).toMatchObject({ key: 'a', state: 'paused', leftMs: 119_500 });
  });

  it('Arrive_WhenAnotherSlidesCountdownIsOnlyReady_ShouldReplaceIt', () => {
    const state = arrive(arrive(NOTHING_OWN, 3, 0), 4, 1000);

    expect(state.countdown).toMatchObject({ key: 'c', state: 'running' });
  });

  it('Arrive_WhenTheCountdownIsUpElsewhere_ShouldEndIt', () => {
    const state = arrive(arrive(NOTHING_OWN, 2, 0), 1, 120_000);

    expect(state.countdown).toBeNull();
  });

  it('Arrive_WhenComingBackToAUsedSlide_ShouldWaitForC', () => {
    const state = arrive(arrive(arrive(NOTHING_OWN, 2, 0), 1, 200_000), 2, 201_000);

    expect(state.countdown).toMatchObject({ key: 'a', state: 'ready', leftMs: 120_000 });
  });

  it('Arrive_WhenOnTheSameSlide_ShouldChangeNothing', () => {
    const state = arrive(NOTHING_OWN, 2, 0);

    expect(arrive(state, 2, 900_000)).toBe(state);
  });

  it('Arrive_AfterTheServersCountdown_ShouldWaitWithNothingUsed', () => {
    const stopped = reduce(arrive(NOTHING_OWN, 2, 0), { type: 'stop', toRoom: true });

    const back = arrive(stopped, 2, 5000);

    expect(back.countdown).toMatchObject({ key: 'a', state: 'ready' });
    expect(back.used.size).toBe(0);
    // The next timer slide starts as it shows.
    expect(arrive(back, 4, 6000).countdown).toMatchObject({ key: 'c', state: 'running' });
    expect(
      arrive(reduce(stopped, { type: 'stop', toRoom: false }), 4, 5000).countdown,
    ).toMatchObject({ state: 'ready' });
  });

  it('Arrive_AfterOnlyFindingOut_ShouldStartAsAFirstArrival', () => {
    const waiting = reduce(NOTHING_OWN, { type: 'stop', toRoom: false });

    expect(arrive(waiting, 2, 0).countdown?.state).toBe('running');
  });

  it('Press_WhenTheSlidesCountdownIsReadyElsewhere_ShouldStartTheSlidesOwn', () => {
    const state = press({ ...arrive(NOTHING_OWN, 3, 0), at: 4 }, 4, 1000);

    expect(state.countdown).toMatchObject({ key: 'c', state: 'running' });
    expect(state.used.has('c')).toBe(true);
  });

  it('Press_WhenTimeIsUp_ShouldChangeNothing', () => {
    const state = arrive(NOTHING_OWN, 2, 0);

    expect(press(state, 2, 120_000)).toBe(state);
  });
});

describe('countdownKeyAt', () => {
  it('CountdownKeyAt_WhenAServerCountdownRunsOut_ShouldAnswerByTheTimeOfThePress', () => {
    const countdown = runningWith(5000);
    countdown.clock!.receivedAt = 100;
    const shown = [{ number: 1, timer: { ...slideTimer(), key: countdown.key } }];

    expect(countdownKeyAt(countdown, shown, 1, 5000)).toEqual({
      command: 'pause',
      key: countdown.key,
    });
    expect(countdownKeyAt(countdown, shown, 1, 5100)).toBeNull();
  });

  it('CountdownKeyAt_WhenPaused_ShouldResume', () => {
    const countdown = pausedWith(1000);

    expect(countdownKeyAt(countdown, slides, 1, 0)).toEqual({
      command: 'start',
      key: countdown.key,
    });
  });
});
