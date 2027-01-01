import { act, createElement, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { landedWheel, spinningWith } from '../test-support/fixtures/wheel';
import { receivedWheel } from './received';
import type { Wheel } from './types';
import { useSpin, type Spin } from './useSpin';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
// Every render's answer, in order.
const renders: Spin[] = [];
const latest = () => renders.at(-1)!;

function Probe({ wheel }: { wheel: Wheel | null }) {
  const spin = useSpin(wheel);
  useEffect(() => {
    renders.push(spin);
  });
  return null;
}

// A wheel as it arrives now, with this much of its spin left.
const arriving = (leftMs: number, id?: number) =>
  receivedWheel({ wheel: spinningWith(leftMs, undefined, id) }).wheel;
const show = (wheel: Wheel | null) => act(async () => root.render(createElement(Probe, { wheel })));
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  renders.length = 0;
  root = createRoot(document.createElement('div'));
});

afterEach(async () => {
  await act(() => root.unmount());
  vi.useRealTimers();
});

describe('useSpin', () => {
  it('is spinning, then not, once, at the moment the time is up', async () => {
    await show(arriving(5_000));
    await pass(4_999);

    expect(renders).toEqual([{ spinning: true, elapsedMs: 0 }]);

    await pass(1);
    const both = [
      { spinning: true, elapsedMs: 0 },
      { spinning: false, elapsedMs: 0 },
    ];

    expect(renders).toEqual(both);
    await pass(10_000);
    expect(renders).toEqual(both);
  });

  it('starts 2 s in when the state arrives 2 s into the spin', async () => {
    await show(arriving(3_000));

    expect(latest()).toEqual({ spinning: true, elapsedMs: 2_000 });
  });

  it('counts the time that passed before a screen mounted', async () => {
    const wheel = arriving(5_000);
    await pass(1_500);

    await show(wheel);

    expect(latest()).toEqual({ spinning: true, elapsedMs: 1_500 });
    await pass(3_500);
    expect(latest().spinning).toBe(false);
  });

  it('corrects the time left for the same id', async () => {
    await show(arriving(5_000));
    await pass(1_000);

    await show(arriving(2_000));

    expect(latest()).toEqual({ spinning: true, elapsedMs: 3_000 });
    await pass(1_999);
    expect(latest().spinning).toBe(true);
    await pass(1);
    expect(latest().spinning).toBe(false);
  });

  it('spins twice for two spins with the same pick', async () => {
    await show(arriving(5_000, 1));
    await pass(5_000);
    expect(latest().spinning).toBe(false);

    await show(arriving(5_000, 2));

    expect(latest()).toEqual({ spinning: true, elapsedMs: 0 });
    await pass(5_000);
    expect(latest().spinning).toBe(false);
  });

  it('keeps a landed spin landed when its id is sent again', async () => {
    await show(arriving(5_000));
    await pass(5_000);

    await show(arriving(200));

    expect(latest().spinning).toBe(false);
  });

  it('has landed without a spin, and stays so when the page wakes', async () => {
    await show(arriving(5_000));
    expect(latest().spinning).toBe(true);

    // The refresh after a sleep: the server sends no spin, and the clock here has barely moved.
    await show(landedWheel());

    expect(latest().spinning).toBe(false);
    await pass(10_000);
    expect(renders.map((spin) => spin.spinning)).toEqual([true, false]);
  });

  it('never spins for a clock whose time is already up', async () => {
    const wheel = arriving(1_000);
    await pass(1_000);

    await show(wheel);
    await pass(5_000);

    expect(renders.length).toBeGreaterThan(0);
    expect(renders.every((spin) => !spin.spinning)).toBe(true);
  });

  it('is not spinning with no wheel', async () => {
    await show(null);

    expect(latest()).toEqual({ spinning: false, elapsedMs: 0 });
  });
});
