import { act, createElement, memo, useEffect, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  guestRunningWith,
  guestSlideTimer,
  pausedWith,
  readyCountdown,
  readyHere,
  runningWith,
  slideTimer,
  upCountdown,
} from '../test-support/fixtures/countdown';
import {
  CountdownSourceProvider,
  SlideTimerProvider,
  type CountdownSource,
} from './CountdownSource';
import { receivedCountdown } from './received';
import type { Countdown, SlideTimer } from './types';
import { useSlideClock, type SlideClock } from './useSlideClock';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const OTHER_KEY = 'ffffffffffffffffffffffffffffffff';

let root: Root;
const seen: { shown: SlideClock | null; frames: (SlideClock | null)[]; beside: number } = {
  shown: null,
  frames: [],
  beside: 0,
};

function Probe() {
  const clock = useSlideClock();
  useEffect(() => {
    seen.shown = clock;
    seen.frames.push(clock);
  });
  return null;
}

// Stands for the slides around the timer's one: memoised, so only a context it reads could render it again.
const Beside = memo(function Beside() {
  useSlideClock();
  useEffect(() => {
    seen.beside += 1;
  });
  return null;
});

// The countdown as a screen holds it: stamped as it arrives.
const arriving = (countdown: Countdown | null, settled = true): CountdownSource => ({
  countdown: countdown && receivedCountdown({ countdown }).countdown,
  settled,
});

const slide = (timer: SlideTimer | undefined, still: boolean, child: ReactNode) =>
  createElement(SlideTimerProvider, { timer, still, children: child });

const show = (
  source: CountdownSource | undefined,
  { timer = slideTimer(), still = false }: { timer?: SlideTimer; still?: boolean } = {},
) =>
  act(() =>
    root.render(
      createElement(CountdownSourceProvider, { source, children: slide(timer, still, <Probe />) }),
    ),
  );
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

const FULL = {
  phase: 'still',
  seconds: 1500,
  share: 1,
  label: 'Lab 1',
  limitMs: 1_500_000,
  warnMs: 60_000,
};

describe('useSlideClock', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] });
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    root = createRoot(document.createElement('div'));
    seen.shown = null;
    seen.frames = [];
    seen.beside = 0;
  });

  afterEach(async () => {
    await act(() => root.unmount());
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  test('UseSlideClock_WhenTheSlideHasNoTimer_ShouldBeNull', async () => {
    await act(() =>
      root.render(
        createElement(CountdownSourceProvider, {
          source: arriving(runningWith(90_000)),
          children: slide(undefined, false, <Probe />),
        }),
      ),
    );

    expect(seen.shown).toBeNull();
  });

  test('UseSlideClock_WhenOutsideASlide_ShouldBeNull', async () => {
    await act(() => root.render(<Probe />));

    expect(seen.shown).toBeNull();
  });

  test('UseSlideClock_WhenThereIsNoLiveSource_ShouldStandAtTheFullTime', async () => {
    await show(undefined);

    expect(seen.shown).toEqual(FULL);
    expect(vi.getTimerCount()).toBe(0);
  });

  test('UseSlideClock_WhenTheSlideIsAStillPicture_ShouldNotMove', async () => {
    await show(arriving(runningWith(90_000)), { still: true });
    await pass(5_000);

    expect(seen.shown).toEqual(FULL);
    expect(vi.getTimerCount()).toBe(0);
  });

  test.each([
    ['ready', readyCountdown(), { phase: 'ready', seconds: 1500, share: 1 }],
    ['running', runningWith(750_000), { phase: 'running', seconds: 750, share: 0.5 }],
    ['paused', pausedWith(728_000), { phase: 'paused', seconds: 728 }],
    ['last', runningWith(60_000), { phase: 'last', seconds: 60 }],
    ['up', upCountdown(), { phase: 'up', seconds: 0, share: 0 }],
  ])('UseSlideClock_WhenItsOwnCountdownIs_%s_ShouldShowThatPhase', async (_, countdown, shown) => {
    await show(arriving(countdown));
    await pass(0);

    expect(seen.shown).toMatchObject({ label: 'Lab 1', limitMs: 1_500_000, ...shown });
  });

  test('UseSlideClock_WhenItsOwnCountdownRuns_ShouldCountDownWithItsOwnLengthAndLabel', async () => {
    await show(arriving(runningWith(90_000, { limitMs: 180_000, label: 'Lab 2' })));
    await pass(30_000);

    expect(seen.shown).toMatchObject({
      phase: 'last',
      seconds: 60,
      share: 60_000 / 180_000,
      label: 'Lab 2',
      limitMs: 180_000,
    });
  });

  test('UseSlideClock_WhenTheCountdownIsAnotherSlides_ShouldStandStill', async () => {
    await show(arriving(runningWith(90_000, { key: OTHER_KEY })));
    await pass(5_000);

    expect(seen.shown).toEqual(FULL);
  });

  test('UseSlideClock_WhenItIsReplacedByAnotherSlidesBetweenTicks_ShouldStandStillAtOnce', async () => {
    await show(arriving(runningWith(90_000)));
    await pass(10_050);
    seen.frames = [];

    await show(arriving(runningWith(30_000, { key: OTHER_KEY })));
    await pass(5_000);

    expect(seen.frames.every((frame) => frame?.phase === 'still' && frame.seconds === 1500)).toBe(
      true,
    );
  });

  test.each([
    [true, 'running'],
    [false, 'still'],
  ])('UseSlideClock_WhenAGuestsCountdownSaysHere_%s_ShouldBe_%s', async (here, phase) => {
    await show(arriving(guestRunningWith(90_000, here)), { timer: guestSlideTimer() });
    await pass(0);

    expect(seen.shown?.phase).toBe(phase);
  });

  test('UseSlideClock_WhenAGuestsCountdownIsReadyElsewhere_ShouldStandAtTheSlidesFullTime', async () => {
    // As sent while the slide on screen has its own timer (C8): the other one's length and no label.
    const elsewhere = { ...readyHere(), here: false, limitMs: 240_000, leftMs: 240_000 };
    delete elsewhere.label;

    await show(arriving(elsewhere), { timer: guestSlideTimer() });
    await pass(0);

    expect(seen.shown).toEqual(FULL);
  });

  test('UseSlideClock_WhenTheStateIsNotAboutThisSlideYet_ShouldStandStill', async () => {
    await show(arriving(null, false));

    expect(seen.shown).toEqual(FULL);
  });

  test('UseSlideClock_WhenThereIsNoCountdown_ShouldBeNull', async () => {
    await show(arriving(null));

    expect(seen.shown).toBeNull();
  });

  test('UseSlideClock_WhenAStateArrivesWhileTheTabIsInTheBackground_ShouldCountFromItsArrival', async () => {
    const listeners: (() => void)[] = [];
    const add = vi.spyOn(document, 'addEventListener').mockImplementation((type, listener) => {
      if (type === 'visibilitychange') listeners.push(listener as () => void);
    });
    await show(arriving(runningWith(90_000)));
    // A background tab's timers are held back, so only the clock moves.
    vi.advanceTimersToNextTimer();
    const source = arriving(runningWith(80_000));
    await show(source);
    vi.spyOn(performance, 'now').mockReturnValue(source.countdown!.clock!.receivedAt + 25_000);

    await act(async () => listeners.at(-1)!());

    expect(seen.shown).toMatchObject({ phase: 'last', seconds: 55 });
    add.mockRestore();
  });

  test('UseSlideClock_WhenATimerSlideTicks_ShouldNotRenderTheSlidesAroundIt', async () => {
    const around = slide(undefined, false, <Beside />);
    await act(() =>
      root.render(
        <CountdownSourceProvider source={arriving(runningWith(90_000))}>
          {slide(slideTimer(), false, <Probe />)}
          {around}
        </CountdownSourceProvider>,
      ),
    );
    seen.frames = [];
    const rendered = seen.beside;

    // One act per tick, as React would otherwise draw them all as one.
    for (let tick = 0; tick < 20; tick += 1) await pass(100);

    expect(seen.frames.length).toBeGreaterThan(10);
    expect(seen.beside).toBe(rendered);
  });
});
