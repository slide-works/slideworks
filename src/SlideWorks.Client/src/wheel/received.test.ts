import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { landedWheel, spinningWith, spinningWheel } from '../test-support/fixtures/wheel';
import { correctedSpin, receivedWheel } from './received';

beforeEach(() => {
  vi.spyOn(performance, 'now').mockReturnValue(1_234);
});
afterEach(() => vi.restoreAllMocks());

describe('receivedWheel', () => {
  it('stamps the spin’s clock and changes nothing else', () => {
    const record = { seq: 3, wheel: spinningWheel() };

    const stamped = receivedWheel(record);

    expect(stamped.wheel.spin!.clock.receivedAt).toBe(1_234);
    expect(stamped).toMatchObject(record);
  });

  it.each([
    ['no wheel', {}],
    ['a null wheel', { wheel: null }],
    ['a wheel that has landed', { wheel: landedWheel() }],
  ])('returns a record with %s as it is', (_, record) => {
    expect(receivedWheel(record)).toBe(record);
  });
});

describe('correctedSpin', () => {
  const held = { seq: 3, wheel: receivedWheel({ wheel: spinningWith(5_000) }).wheel };

  it('takes the clock of the same spin and nothing else', () => {
    const fresh = { wheel: { ...spinningWith(2_000), before: ['Alex Chen'] } };

    const next = correctedSpin(held, fresh);

    expect(next.wheel.spin!.clock).toEqual(fresh.wheel.spin!.clock);
    expect(next.wheel.before).toEqual(held.wheel.before);
  });

  it('lands a spin the server no longer sends', () => {
    const next = correctedSpin(held, { wheel: landedWheel() });

    expect(next.wheel).not.toHaveProperty('spin');
    expect(next.wheel.last).toEqual(held.wheel.last);
  });

  it('leaves another spin for its own seq', () => {
    expect(correctedSpin(held, { wheel: spinningWith(5_000, undefined, 7) })).toBe(held);
  });

  it('never starts a spin on a record that holds none', () => {
    const landed = { wheel: landedWheel() };

    expect(correctedSpin(landed, { wheel: spinningWheel() })).toBe(landed);
  });
});
