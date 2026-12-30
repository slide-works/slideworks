import { act, createElement, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { phaseOf, useCountdownPhase, type CountdownTime } from './phase';
import type { Countdown } from './types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const WARN = 60_000;

describe('phaseOf', () => {
  test.each([
    [WARN + 1, 'running'],
    [WARN, 'last'],
    [1, 'last'],
    [0, 'up'],
  ])('PhaseOf_WhenRunningWith_%i_MsLeft_ShouldBe_%s', (leftMs, expected) => {
    expect(phaseOf({ state: 'running', warnMs: WARN }, leftMs)).toBe(expected);
  });

  test.each(['ready', 'paused'] as const)(
    'PhaseOf_When_%s_InsideItsLastMinute_ShouldStaySo',
    (state) => {
      expect(phaseOf({ state, warnMs: WARN }, 1)).toBe(state);
    },
  );
});

let root: Root;
// shown is the last frame drawn, frames every one of them.
const seen: { shown: CountdownTime | null; frames: (CountdownTime | null)[] } = {
  shown: null,
  frames: [],
};

function Probe({ countdown }: { countdown: Countdown | null }) {
  const time = useCountdownPhase(countdown);
  useEffect(() => {
    seen.shown = time;
    seen.frames.push(time);
  });
  return null;
}

const base = { limitMs: 120_000, warnMs: WARN };
// Running with leftMs to go, arriving now.
const running = (leftMs: number): Countdown => ({
  ...base,
  state: 'running',
  clock: {
    closesAt: 1_000_000 + leftMs,
    limitMs: base.limitMs,
    now: 1_000_000,
    receivedAt: performance.now(),
  },
});

const show = (countdown: Countdown | null) =>
  act(() => root.render(createElement(Probe, { countdown })));
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

describe('useCountdownPhase', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] });
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    root = createRoot(document.createElement('div'));
    seen.frames = [];
  });

  afterEach(async () => {
    await act(() => root.unmount());
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  test('UseCountdownPhase_WhenNoCountdown_ShouldBeNull', async () => {
    await show(null);

    expect(seen.shown).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  test.each(['ready', 'paused'] as const)(
    'UseCountdownPhase_When_%s_ShouldShowTimeLeftWithoutTicking',
    async (state) => {
      await show({ ...base, state, leftMs: 30_500 });
      await pass(5_000);

      expect(seen.shown).toEqual({
        phase: state,
        leftMs: 30_500,
        seconds: 31,
        share: 30_500 / 120_000,
      });
      expect(vi.getTimerCount()).toBe(0);
    },
  );

  test('UseCountdownPhase_WhenRunning_ShouldCountDownToUp', async () => {
    await show(running(61_000));
    await pass(0);
    expect(seen.shown).toMatchObject({ phase: 'running', seconds: 61 });

    await pass(1_000);
    expect(seen.shown).toMatchObject({ phase: 'last', seconds: 60, share: 0.5 });

    await pass(60_000);
    expect(seen.shown).toEqual({ phase: 'up', leftMs: 0, seconds: 0, share: 0 });
  });

  // The leftMs of each frame drawn by what comes next.
  const framesOf = async (step: () => unknown) => {
    seen.frames = [];
    await step();
    return [...new Set(seen.frames.map((frame) => frame?.leftMs))];
  };

  test('UseCountdownPhase_WhenPausedThenResumed_ShouldHoldThenCountOn', async () => {
    await show(running(90_000));
    await pass(10_000);

    const paused = await framesOf(async () => {
      await show({ ...base, state: 'paused', leftMs: 80_000 });
      await pass(5_000);
    });
    expect(paused).toEqual([80_000]);
    expect(seen.shown).toMatchObject({ phase: 'paused', seconds: 80 });
    expect(vi.getTimerCount()).toBe(0);

    const resumed = await framesOf(() => show(running(80_000)));
    expect(resumed).toEqual([80_000]);

    await pass(20_000);
    expect(seen.shown).toMatchObject({ phase: 'last', seconds: 60 });
  });

  test('UseCountdownPhase_WhenTheCountdownChanges_ShouldShowOnlyTheNewOne', async () => {
    await show(running(90_000));
    await pass(10_000);

    const changed = await framesOf(() => show(running(30_000)));

    expect(changed).toEqual([30_000]);
    expect(seen.shown).toMatchObject({ phase: 'last', seconds: 30 });
  });
});
