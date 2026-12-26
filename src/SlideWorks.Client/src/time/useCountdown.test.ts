import { act, createElement, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RoundClock } from './types';
import { useCountdown, type Countdown } from './useCountdown';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
// What the probe last showed, and how often it rendered.
const seen: { shown: Countdown | null; renders: number } = { shown: null, renders: 0 };
let reducedMotion: boolean;

function Probe({ clock }: { clock: RoundClock | null }) {
  const countdown = useCountdown(clock);
  useEffect(() => {
    seen.shown = countdown;
    seen.renders += 1;
  });
  return null;
}

// 30 seconds left of a 60 second round, arriving now. The server's times are nothing like this machine's clock.
const sent = (over: Partial<RoundClock> = {}): RoundClock => ({
  closesAt: 1_030_000,
  limitMs: 60_000,
  now: 1_000_000,
  receivedAt: performance.now(),
  ...over,
});

const show = (clock: RoundClock | null) => act(() => root.render(createElement(Probe, { clock })));
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] });
  reducedMotion = false;
  seen.renders = 0;
  vi.stubGlobal('matchMedia', () => ({
    get matches() {
      return reducedMotion;
    },
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  root = createRoot(document.createElement('div'));
});

afterEach(async () => {
  await act(() => root.unmount());
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('useCountdown', () => {
  it('is null without a clock', async () => {
    await show(null);

    expect(seen.shown).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('counts from the time it arrived', async () => {
    const clock = sent();
    await pass(10_000);

    await show(clock);
    await pass(0);
    expect(seen.shown).toEqual({ leftMs: 20_000, seconds: 20, share: 20_000 / 60_000 });

    // The wall clock jumping an hour changes nothing.
    vi.setSystemTime(3_600_000);
    await pass(5_000);
    expect(seen.shown?.leftMs).toBe(15_000);
  });

  it('rounds the seconds up and ticks 10 times a second', async () => {
    await show(sent());
    await pass(100);

    expect(seen.shown).toMatchObject({ leftMs: 29_900, seconds: 30 });
  });

  it('never goes below zero', async () => {
    await show(sent({ now: 1_040_000 }));
    await pass(0);
    expect(seen.shown).toEqual({ leftMs: 0, seconds: 0, share: 0 });

    await show(sent({ closesAt: 1_000_250 }));
    await pass(5_000);
    expect(seen.shown).toEqual({ leftMs: 0, seconds: 0, share: 0 });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('ticks once a second under reduced motion', async () => {
    reducedMotion = true;
    await show(sent({ closesAt: 1_030_400 }));
    await pass(0);
    const before = seen.renders;

    await pass(399);
    expect(seen.renders).toBe(before);
    await pass(1);
    expect(seen.shown).toMatchObject({ leftMs: 30_000, seconds: 30 });
    await pass(999);
    expect(seen.shown?.seconds).toBe(30);
    await pass(1);
    expect(seen.shown).toMatchObject({ leftMs: 29_000, seconds: 29 });
  });

  it('does not jump when the same round is sent again, and follows added time', async () => {
    await show(sent());
    await pass(10_000);

    await show(sent({ now: 1_010_000 }));
    await pass(0);
    expect(seen.shown?.leftMs).toBe(20_000);

    await show(sent({ closesAt: 1_040_000, limitMs: 70_000, now: 1_010_000 }));
    await pass(0);
    expect(seen.shown).toEqual({ leftMs: 30_000, seconds: 30, share: 30_000 / 70_000 });
  });

  it('catches up when the page shows again', async () => {
    await show(sent());
    await pass(0);
    // A slowed tab: time passes and no timer runs.
    const real = performance.now.bind(performance);
    const later = vi.spyOn(performance, 'now').mockImplementation(() => real() + 12_000);

    await act(async () => void document.dispatchEvent(new Event('visibilitychange')));

    expect(seen.shown?.leftMs).toBe(18_000);
    later.mockRestore();
  });
});
