import { useContext } from 'react';
import { CountdownSourceContext, SlideTimerContext } from './CountdownSource';
import { useCountdownPhase } from './phase';
import type { CountdownPhase } from './types';

// What a slide part draws of its timer (C5). still is the full time, not moving; seconds rounds up and share is the part
// of the limit still left, 0 to 1.
export type SlideClock = {
  phase: 'still' | CountdownPhase;
  seconds: number;
  share: number;
  label?: string;
  limitMs: number;
  warnMs: number;
};

// The clock of the slide being drawn, or null: the slide has no timer, or its countdown was cleared. A countdown is this
// slide's when it has the slide's key; a guest's has no key and says so itself (here).
export function useSlideClock(): SlideClock | null {
  const { timer, still } = useContext(SlideTimerContext);
  const source = useContext(CountdownSourceContext);
  const live = timer && !still ? source : undefined;
  // Every countdown, whether or not it is this slide's: a clock first given late draws one stale frame.
  const time = useCountdownPhase(live?.countdown);
  if (!timer) return null;

  const standing: SlideClock = {
    phase: 'still',
    seconds: Math.ceil(timer.limitMs / 1000),
    share: 1,
    label: timer.label,
    limitMs: timer.limitMs,
    warnMs: timer.warnMs,
  };
  if (!live) return standing;
  const { countdown, settled } = live;
  if (!countdown) return settled ? null : standing;
  const own = countdown.key === undefined ? countdown.here : countdown.key === timer.key;
  if (!own || !time) return standing;
  return {
    phase: time.phase,
    seconds: time.seconds,
    share: time.share,
    label: countdown.label,
    limitMs: countdown.limitMs,
    warnMs: countdown.warnMs,
  };
}
