import { useCountdown } from '../time/useCountdown';
import type { Countdown, CountdownPhase } from './types';

// Which phase a countdown is in with leftMs to go. Only a running one turns last or up: a paused one inside its last
// minute is still paused.
export function phaseOf(
  { state, warnMs }: Pick<Countdown, 'state' | 'warnMs'>,
  leftMs: number,
): CountdownPhase {
  if (state !== 'running') return state;
  if (leftMs <= 0) return 'up';
  return leftMs <= warnMs ? 'last' : 'running';
}

// seconds rounds up, so 0 shows only when the time is up; share is the part of the limit still left, 0 to 1.
export type CountdownTime = {
  phase: CountdownPhase;
  leftMs: number;
  seconds: number;
  share: number;
};

// The countdown's phase and time now, or null without one. It ticks only while running, as useCountdown does. Give it
// the countdown whether or not it is drawn: a clock first given some time after it arrived, or taken away and given
// back, draws one stale frame with too much time left.
export function useCountdownPhase(countdown: Countdown | null | undefined): CountdownTime | null {
  const ticking = useCountdown(countdown?.state === 'running' ? countdown.clock : null);
  if (!countdown) return null;
  const leftMs = countdown.state === 'running' ? ticking?.leftMs : countdown.leftMs;
  if (leftMs === undefined) return null;
  return {
    phase: phaseOf(countdown, leftMs),
    leftMs,
    seconds: Math.ceil(leftMs / 1000),
    share: Math.min(1, leftMs / countdown.limitMs),
  };
}
