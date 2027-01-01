// The wheel's side of time/received.ts: every place that takes a state with a wheel stamps its spin's clock as it
// arrives.
import { receivedClock } from '../time/received';
import type { Wheel } from './types';

type Wheeled = { wheel?: Wheel | null };

// For a record that holds a wheel: a presentation state, an audience state or a guest's view of one. Without a spin the
// record is returned as it is, the same object.
export function receivedWheel<T extends Wheeled>(record: T): T {
  const wheel = record.wheel;
  if (!wheel?.spin) return record;
  return { ...record, wheel: { ...wheel, spin: receivedClock(wheel.spin) } };
}

// For a state the server sent again under the seq already held (a page that shows again): only the spin's clock can have
// moved. The same spin takes the new clock, and a spin the server no longer sends is over. Nothing else is taken, and
// another spin is left for its own seq. fresh is stamped already. held is returned as it is when it has no spin.
export function correctedSpin<T extends Wheeled>(held: T, fresh: Wheeled): T {
  const wheel = held.wheel;
  if (!wheel?.spin) return held;
  const spin = fresh.wheel?.spin;
  if (!spin) {
    const landed = { ...wheel };
    delete landed.spin;
    return { ...held, wheel: landed };
  }
  if (spin.id !== wheel.spin.id) return held;
  return { ...held, wheel: { ...wheel, spin: { ...wheel.spin, clock: spin.clock } } };
}
