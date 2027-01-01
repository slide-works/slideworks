// The wheel's wire samples (C3) as typed fixtures, built from src/contracts/screens/wheel.json. Each call returns a
// fresh copy. A spin is as it was sent: its clock has no receivedAt, which the client stamps as it arrives
// (wheel/received.ts), so a test that hands one straight to a screen stamps it with receivedWheel.
import wheelJson from '@contracts/screens/wheel.json' with { type: 'json' };
import type { Wheel, WheelSpin } from '../../wheel/types';
import type { Widen } from './widen';

type Sent = Omit<Wheel, 'spin'> & {
  spin?: Omit<WheelSpin, 'clock'> & { clock: Omit<WheelSpin['clock'], 'receivedAt'> };
};

const SAMPLE = wheelJson satisfies Record<'ready' | 'spinning' | 'landed' | 'guest', Widen<Sent>>;

// The samples' server moment, and the slide's key.
const NOW = SAMPLE.spinning.spin.clock.now;
export const WHEEL_KEY = SAMPLE.ready.key;

// A clock is typed as the client holds it, so a screen takes a fixture as it is; see the note above.
const wheelOf = (sample: unknown) => structuredClone(sample) as Wheel;

export const readyWheel = () => wheelOf(SAMPLE.ready);
export const spinningWheel = () => wheelOf(SAMPLE.spinning);
export const landedWheel = () => wheelOf(SAMPLE.landed);
// A guest's, mid-spin: no key.
export const guestWheel = () => wheelOf(SAMPLE.guest);

// The wheel with this much of its spin left, as a state sent then would have it. id says which spin.
export function spinningWith(leftMs: number, wheel: Wheel = spinningWheel(), id?: number): Wheel {
  const spin = wheel.spin ?? spinningWheel().spin!;
  return {
    ...wheel,
    spin: { ...spin, id: id ?? spin.id, clock: { ...spin.clock, closesAt: NOW + leftMs } },
  };
}
