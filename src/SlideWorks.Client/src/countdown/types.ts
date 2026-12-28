// The countdown timer as the client holds it. A timer is the setting on a slide, a countdown is the one counting (or
// waiting) in a presentation. The talk timer is another thing and isn't here.
import type { RoundClock } from '../time/types';

// A slide's timer (C2). key, chime and start are left off a guest's. key is compared and never built from.
export type SlideTimer = {
  key?: string;
  limitMs: number;
  warnMs: number;
  label?: string;
  chime?: boolean;
  start?: 'onArrival' | 'manual';
};

// The countdown of a presentation (C3), as a presenter and as a guest get it. key, setMs, chime and soundBlocked are a
// presenter's only, here is a guest's only: true when the slide on screen is the countdown's own. While running there is
// a clock, while ready or paused there is leftMs instead. Up isn't a state: it is running with no time left.
export type Countdown = {
  key?: string;
  here?: boolean;
  state: 'ready' | 'running' | 'paused';
  limitMs: number;
  setMs?: number;
  warnMs: number;
  label?: string;
  chime?: boolean;
  clock?: RoundClock;
  leftMs?: number;
  soundBlocked?: boolean;
};

// What a window hands back to a server that has no state (C4): leftMs for every state and no clock, leftMs being what is
// left at the moment of sending.
export type CountdownResume = {
  key: string;
  state: Countdown['state'];
  limitMs: number;
  setMs: number;
  warnMs: number;
  label?: string;
  chime: boolean;
  leftMs: number;
  soundBlocked?: boolean;
};

export type CountdownCommand =
  'start' | 'pause' | 'add' | 'subtract' | 'reset' | 'clear' | 'replace';

// key is the slide the button was for.
export type CountdownRequest = { command: CountdownCommand; key: string };

export type CountdownPhase = 'ready' | 'running' | 'paused' | 'last' | 'up';
