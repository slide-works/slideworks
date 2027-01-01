import wheelJson from '@contracts/screens/wheel.json' with { type: 'json' };
import { describe, expect, it } from 'vitest';
import type { Wheel } from '../../wheel/types';
import { spinningWith } from './wheel';

// The run-time half of the wheel fixtures' check: `satisfies` in wheel.ts checks field names and value kinds.
const MEMBERS = Object.keys({
  key: true,
  total: true,
  on: true,
  off: true,
  picked: true,
  last: true,
  stays: true,
  canSpin: true,
  before: true,
  spin: true,
} satisfies Record<keyof Wheel, true>).sort();
const without = (...left: string[]) => MEMBERS.filter((member) => !left.includes(member));
const sorted = (value: object) => Object.keys(value).sort();

describe('wheel.json', () => {
  it('holds a presenter’s wheel before, during and after a spin', () => {
    expect(sorted(wheelJson.ready)).toEqual(without('last', 'spin'));
    expect(sorted(wheelJson.spinning)).toEqual(MEMBERS);
    expect(sorted(wheelJson.landed)).toEqual(without('spin'));
  });

  it('holds a guest’s wheel, without the presenter’s members', () => {
    expect(sorted(wheelJson.guest)).toEqual(without('key', 'picked', 'stays', 'canSpin'));
  });

  it('gives a spin with the time left asked for', () => {
    const { clock, id } = spinningWith(1_200, undefined, 7).spin!;

    expect([id, clock.closesAt - clock.now]).toEqual([7, 1_200]);
  });
});
