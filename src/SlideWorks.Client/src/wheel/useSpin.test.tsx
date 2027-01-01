import { act, createElement, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { landedWheel, readyWheel, spinningWith, WHEEL_KEY } from '../test-support/fixtures/wheel';
import { receivedWheel } from './received';
import type { Wheel } from './types';
import { useSlideWheel } from './useSlideWheel';
import { useSpin, type Spin } from './useSpin';
import { SlideWheelProvider, WheelSourceProvider } from './WheelSource';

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
const keyless = (wheel: Wheel): Wheel => {
  const guests = { ...wheel };
  delete guests.key;
  return guests;
};
const show = (wheel: Wheel | null) => act(async () => root.render(createElement(Probe, { wheel })));
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
// The renders a step adds, without the ones before it.
const rendersOf = async (step: Promise<unknown>) => {
  const from = renders.length;
  await step;
  return renders.slice(from);
};
const another = (wheel: Wheel): Wheel => ({
  ...wheel,
  key: 'another-slide',
  last: { index: 3, name: 'Yuki' },
});

// A slide's own hook under the live wheel, as a layout reads it: slide A's, while the source moves between slides.
function SlideProbe() {
  return createElement(Probe, { wheel: useSlideWheel() });
}
const onSlideA = (live: Wheel) =>
  act(async () =>
    root.render(
      createElement(WheelSourceProvider, {
        source: { wheel: live },
        children: createElement(SlideWheelProvider, {
          wheel: { key: WHEEL_KEY! },
          still: false,
          children: createElement(SlideProbe),
        }),
      }),
    ),
  );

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

  it('lands on the moment for a clock that arrived between two milliseconds', async () => {
    const wheel = arriving(5_000)!;
    const clock = { ...wheel.spin!.clock, receivedAt: wheel.spin!.clock.receivedAt - 0.5 };
    await show({ ...wheel, spin: { ...wheel.spin!, clock } });

    await pass(4_999);

    expect(latest().spinning).toBe(true);
    await pass(1);
    expect(latest().spinning).toBe(false);
  });

  it.each([
    ['the same presenter’s wheel', arriving(5_000)!, landedWheel()],
    ['the same guest’s wheel', keyless(arriving(5_000)!), keyless(landedWheel())],
  ])('stays landed when %s came without the spin', async (_, spinning, landed) => {
    await show(spinning);
    // The state without a spin, as from a server whose clock is a little ahead, then one with time still left.
    await show({ ...landed, last: spinning.last, before: spinning.before });
    const after = await rendersOf(show(spinning));

    expect(after).toEqual([{ spinning: false, elapsedMs: 0 }]);
  });

  it('is given back after the time is up: not spinning, from the first render', async () => {
    const held = arriving(5_000);
    await show(held);
    await show(null);
    await pass(6_000);

    const back = await rendersOf(show(held));

    expect(back.length).toBeGreaterThan(0);
    expect(back.every((spin) => !spin.spinning)).toBe(true);
  });

  it('is given back 3 s into the spin: starts there', async () => {
    const held = arriving(5_000);
    await show(held);
    await show(null);
    await pass(3_000);

    const back = await rendersOf(show(held));

    expect(back).toEqual([{ spinning: true, elapsedMs: 3_000 }]);
    await pass(1_999);
    expect(latest().spinning).toBe(true);
    await pass(1);
    expect(latest().spinning).toBe(false);
  });

  it.each([
    ['has no spin', another(readyWheel())],
    ['has no key and no spin', keyless(another(readyWheel()))],
    ['is spinning too', another(arriving(5_000, 2)!)],
  ])('is given back after another wheel that %s: starts where it is', async (_, other) => {
    const held = arriving(5_000, 1)!;
    const first = other.key === undefined ? keyless(held) : held;
    await show(first);
    await pass(1_000);
    await show(other);
    await pass(2_000);

    const back = await rendersOf(show(first));

    expect(back).toEqual([{ spinning: true, elapsedMs: 3_000 }]);
  });
});

describe('useSpin on a slide’s own wheel', () => {
  it.each([
    [3_000, { spinning: true, elapsedMs: 3_000 }],
    [6_000, { spinning: false, elapsedMs: 0 }],
  ])('answers for a slide that is back %i ms later', async (away, expected) => {
    const held = arriving(5_000)!;
    await onSlideA(held);
    await onSlideA(another(readyWheel()));
    expect(latest()).toEqual({ spinning: false, elapsedMs: 0 });
    await pass(away);

    const back = await rendersOf(onSlideA(held));

    expect(back.length).toBeGreaterThan(0);
    expect(back.every((spin) => spin.spinning === expected.spinning)).toBe(true);
    expect(latest()).toEqual(expected);
  });
});
