import { useEffect, useState } from 'react';
import type { Wheel } from './types';

// elapsedMs is how far into the spin the wheel was when this screen first counted from this clock, so a turn that is
// joined in the middle starts there. It stands still between renders, and is 0 when nothing spins.
export type Spin = { spinning: boolean; elapsedMs: number };

// Whether the wheel is still turning, counted from its stamped clock with performance.now() (C7). Nothing may name the
// result while spinning is true. It re-renders once, as the time is up. A state for the same spin.id only corrects the
// time left, another id starts over, and a wheel without a spin has landed. A spin that has landed here stays landed.
export function useSpin(wheel: Wheel | null | undefined): Spin {
  const [at] = useState(() => performance.now());
  const [landed, setLanded] = useState<number | null>(null);
  const spin = wheel?.spin;
  const id = spin?.id;
  const closesAt = spin?.clock.closesAt;
  const now = spin?.clock.now;
  const receivedAt = spin?.clock.receivedAt;

  useEffect(() => {
    if (id === undefined || closesAt === undefined || now === undefined) return;
    if (receivedAt === undefined) return;
    const left = closesAt - now - (performance.now() - receivedAt);
    const timer = setTimeout(() => setLanded(id), Math.max(0, left));
    return () => clearTimeout(timer);
  }, [id, closesAt, now, receivedAt]);

  if (!spin || spin.id === landed) return { spinning: false, elapsedMs: 0 };
  const { clock } = spin;
  // A moment from before the clock arrived counts as its arrival.
  const left = clock.closesAt - clock.now - Math.max(0, at - clock.receivedAt);
  if (left <= 0) return { spinning: false, elapsedMs: 0 };
  return { spinning: true, elapsedMs: Math.max(0, clock.limitMs - left) };
}
