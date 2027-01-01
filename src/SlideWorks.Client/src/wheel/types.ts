// The wheel as the client holds it (C3, C7).
import type { RoundClock } from '../time/types';

// One entry, by its place in the slide's list.
export type WheelPick = { index: number; name: string };

// A turn of the wheel. id says which spin it is: clients tell spins apart by it alone. clock is what is left of it, and
// land is how far off the picked slice's middle it stops, as a share of a slice.
export type WheelSpin = { id: number; clock: RoundClock; land: number };

// The wheel of the slide on screen, as a presenter and as a guest get it. key, picked, stays and canSpin are a
// presenter's only. off is every index not on the wheel, rising, and before is newest first. spin is left off once it
// has no time left. last is there from the start of a spin, so nothing may show or say it before the spin ends.
export type Wheel = {
  key?: string;
  total: number;
  on: number;
  off: number[];
  picked?: number[];
  last?: WheelPick;
  stays?: boolean;
  canSpin?: boolean;
  before: string[];
  spin?: WheelSpin;
};

export type WheelCommand = 'spin' | 'keepIn' | 'takeOff' | 'putBack' | 'reset';

// key is the slide the button was for, and index the entry, for the commands about one.
export type WheelRequest = { command: WheelCommand; key: string; index?: number };

// A drawn slide's own wheel: the key that the state's wheel is matched to.
export type SlideWheel = { key: string };
