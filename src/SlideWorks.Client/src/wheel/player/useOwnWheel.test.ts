import { act, createElement, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { spinWheel, type OwnSpinRequest } from '../api';
import type { Wheel } from '../types';
import { useOwnWheel, type OwnWheel } from './useOwnWheel';

vi.mock('../api', () => ({ spinWheel: vi.fn() }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Slides 2 and 3 are wheels.
const slots = { entries: ['Ben', 'Noor', 'Yuki'] };
const slides = [{}, { wheel: { key: 'a' }, slots }, { wheel: { key: 'b' }, slots }];
const unspun = (key: string) => ({ key, total: 3, on: 3, off: [], before: [] });

// Each call waits until the test answers it.
const calls: {
  key: string;
  body: OwnSpinRequest;
  resolve(wheel: Wheel): void;
  reject(): void;
}[] = [];
const onFailed = vi.fn();
const onAnswered = vi.fn();

const answered = (key: string, name: string, spinLeftMs = 0): Wheel => ({
  key,
  total: 3,
  on: 2,
  off: [1],
  picked: [1],
  last: { index: 0, name },
  stays: false,
  canSpin: true,
  before: ['Alex'],
  ...(spinLeftMs > 0 && {
    spin: {
      id: 1,
      land: 0,
      clock: { closesAt: 1000 + spinLeftMs, now: 1000, limitMs: 5000, receivedAt: 0 },
    },
  }),
});

let root: Root;
let own: OwnWheel | undefined;

function Probe({ enabled }: { enabled: boolean }) {
  const latest = useOwnWheel('deck', slides, enabled, onFailed, onAnswered);
  useEffect(() => {
    own = latest;
  });
  return null;
}

const render = (enabled = true) => act(async () => root.render(createElement(Probe, { enabled })));
const answer = (call: number, wheel: Wheel) => act(async () => calls[call]!.resolve(wheel));

async function press(how: 'next' | 'spin', slide = 2) {
  let result: ReturnType<OwnWheel['next']> = null;
  await act(async () => {
    result = own![how](slide);
  });
  // Wrapped, so that awaiting the press doesn't wait for its answer.
  return { result: result as ReturnType<OwnWheel['next']> };
}

beforeEach(async () => {
  calls.length = 0;
  onFailed.mockClear();
  onAnswered.mockClear();
  vi.mocked(spinWheel).mockReset();
  vi.mocked(spinWheel).mockImplementation(
    (_, key, body) =>
      new Promise((resolve, reject) => {
        calls.push({ key, body, resolve, reject: () => reject(new Error('lost')) });
      }),
  );
  root = createRoot(document.createElement('div'));
  await render();
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
});

describe('useOwnWheel', () => {
  it('sends the last answer back with the next spin, each wheel with its own', async () => {
    await press('spin');
    await answer(0, answered('a', 'Ben'));
    await press('spin', 3);
    await press('spin');

    expect(calls.map((c) => c.key)).toEqual(['a', 'b', 'a']);
    expect(calls[1]!.body).toEqual({ off: [], picked: [], last: null, before: [] });
    expect(calls[2]!.body).toEqual({
      off: [1],
      picked: [1],
      last: { index: 0, name: 'Ben' },
      before: ['Alex'],
    });
    expect(own!.wheelAt(2)?.last?.name).toBe('Ben');
    expect(own!.wheelAt(3)).toEqual(unspun('b'));
    expect(own!.wheelAt(1)).toBeNull();
    expect([own!.entryStep(1), own!.entryStep(2), own!.entryStep(3)]).toEqual([undefined, 1, 0]);
  });

  it('stamps an answer as it arrives, and spins nothing while it turns', async () => {
    const { result: first } = await press('spin');
    const sent = answered('a', 'Ben', 60_000);
    delete (sent.spin!.clock as Partial<{ receivedAt: number }>).receivedAt;
    await answer(0, sent);

    await expect(first).resolves.toBe(true);
    expect(own!.wheelAt(2)?.spin?.clock.receivedAt).toBeGreaterThan(0);
    await expect((await press('spin')).result).resolves.toBe(false);
    expect(calls).toHaveLength(1);
  });

  it('holds a second press while the first is unanswered', async () => {
    const { result: first } = await press('next');
    const { result: second } = await press('next');
    const { result: key } = await press('spin');

    expect(calls).toHaveLength(1);
    await expect(second).resolves.toBe(false);
    await expect(key).resolves.toBe(false);
    await answer(0, answered('a', 'Ben'));
    await expect(first).resolves.toBe(true);
  });

  it('takes Next as a plain step after a pick, and anywhere but a wheel', async () => {
    await press('next');
    await answer(0, answered('a', 'Ben'));

    expect((await press('next')).result).toBeNull();
    expect((await press('next', 1)).result).toBeNull();
    expect(calls).toHaveLength(1);
  });

  it('says a wheel that could not spin was not spun, and lets Next take its step', async () => {
    const unspun: Wheel = { key: 'a', total: 1, on: 1, off: [], canSpin: false, before: [] };
    const { result: clicked } = await press('spin');
    await answer(0, unspun);
    const { result: next } = await press('next');
    await answer(1, unspun);

    await expect(clicked).resolves.toBe(false);
    await expect(next).resolves.toBe(true);
  });

  const fail = (call: number) => act(async () => calls[call]!.reject());

  it('reports a failed call once, and has Next leave the slide until the player moves', async () => {
    const { result: first } = await press('next');
    await fail(0);

    await expect(first).resolves.toBe(false);
    expect(onFailed).toHaveBeenCalledTimes(1);
    expect(onAnswered).not.toHaveBeenCalled();
    expect((await press('next')).result).toBe('leave');
    expect((await press('next')).result).toBe('leave');
    expect(calls).toHaveLength(1);
    // On another slide: coming back to the wheel, Next spins it again.
    act(() => own!.moved());
    await press('next');
    expect(calls).toHaveLength(2);
  });

  it('tries again by W after a failed spin, and Next is held by that call', async () => {
    await press('next');
    await fail(0);

    await press('spin');
    const { result: held } = await press('next');

    expect(calls).toHaveLength(2);
    await expect(held).resolves.toBe(false);
    await answer(1, answered('a', 'Ben'));
    expect(onAnswered).toHaveBeenCalledTimes(1);
  });

  it('counts 10 s with no answer as a failure, and drops the late one', async () => {
    vi.useFakeTimers();
    const { result: first } = await press('next');
    await act(() => vi.advanceTimersByTimeAsync(9_999));
    expect(onFailed).not.toHaveBeenCalled();

    await act(() => vi.advanceTimersByTimeAsync(1));

    await expect(first).resolves.toBe(false);
    expect(onFailed).toHaveBeenCalledTimes(1);
    await answer(0, answered('a', 'Ben'));
    expect(onAnswered).not.toHaveBeenCalled();
    expect(own!.wheelAt(2)).toEqual(unspun('a'));
    expect((await press('next')).result).toBe('leave');
  });

  it('forgets a failed spin when disabled', async () => {
    await press('next');
    await fail(0);

    await render(false);
    await render();
    await press('next');

    expect(calls).toHaveLength(2);
  });

  it('forgets every wheel when disabled, and drops an answer still on its way', async () => {
    await press('spin');
    await answer(0, answered('a', 'Ben'));
    const { result: late } = await press('spin', 3);
    await render(false);

    expect(own).toBeUndefined();
    await answer(1, answered('b', 'Noor'));
    await expect(late).resolves.toBe(false);

    await render();
    expect(own!.wheelAt(2)).toEqual(unspun('a'));
    expect(own!.wheelAt(3)).toEqual(unspun('b'));
    await press('spin');
    expect(calls[2]!.body.last).toBeNull();
  });
});
