import { useEffect, useState } from 'react';
import type { RoundClock } from './types';

// seconds rounds up, so 0 shows only when the time is up; share is the part of the limit still left, 0 to 1.
export type Countdown = { leftMs: number; seconds: number; share: number };

const TICK_MS = 100;
const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

// at is a performance.now() value. A moment from before the clock arrived counts as its arrival.
const leftAt = ({ closesAt, now, receivedAt }: RoundClock, at: number) =>
  Math.max(0, closesAt - now - Math.max(0, at - receivedAt));

// The time left on a round's clock, or null without one. It ticks 10 times a second, and once a second, as each second
// ends, under reduced motion. It only counts: a screen locks nothing at 0, the server's closed state does that. A page
// that slept reads its view again for a new clock, because performance.now() can stop while a phone sleeps.
// Call it in a component that is mounted only while there is a clock. One that stays mounted while its clock goes away
// and comes back draws one frame from its last tick, with too much time left.
export function useCountdown(clock: RoundClock | null | undefined): Countdown | null {
  const [at, setAt] = useState(() => performance.now());
  const closesAt = clock?.closesAt;
  const now = clock?.now;
  const receivedAt = clock?.receivedAt;

  useEffect(() => {
    if (closesAt === undefined || now === undefined || receivedAt === undefined) return;
    const reduced = window.matchMedia(REDUCED_MOTION);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = () => {
      clearTimeout(timer);
      const time = performance.now();
      setAt(time);
      const left = Math.max(0, closesAt - now - (time - receivedAt));
      if (left > 0)
        timer = setTimeout(tick, reduced.matches ? Math.ceil(left % 1000) || 1000 : TICK_MS);
    };
    timer = setTimeout(tick, 0);
    // A tab in the background has its timers slowed, so it catches up as soon as it shows again.
    document.addEventListener('visibilitychange', tick);
    reduced.addEventListener('change', tick);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', tick);
      reduced.removeEventListener('change', tick);
    };
  }, [closesAt, now, receivedAt]);

  if (!clock) return null;
  const leftMs = leftAt(clock, at);
  return {
    leftMs,
    seconds: Math.ceil(leftMs / 1000),
    share: Math.min(1, leftMs / clock.limitMs),
  };
}
