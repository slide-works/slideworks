import { useEffect, useMemo, useState } from 'react';
import type { RoundClock } from '../time/types';
import type { Wheel } from './types';

// elapsedMs is how far into the spin the wheel was when this screen was last handed this clock, so a turn that is
// joined or come back to in the middle starts there. It stands still between renders, and is 0 when nothing spins.
export type Spin = { spinning: boolean; elapsedMs: number };

// What has been seen here: the id of each wheel's latest spin, and the spins that have landed.
type Seen = { spins: ReadonlyMap<string, number>; landed: ReadonlySet<number> };

// Which wheel a state is about. A guest's has no key, so the last pick and the ones before it tell two of them apart:
// no command changes either while a wheel spins.
const wheelOf = ({ key, last, before }: Wheel) =>
  JSON.stringify([key, last?.index, last?.name, before]);

const withLanded = (seen: Seen, id: number): Seen =>
  seen.landed.has(id) ? seen : { ...seen, landed: new Set(seen.landed).add(id) };

type Timing = Pick<RoundClock, 'closesAt' | 'now' | 'receivedAt'>;

// The time left now, counted with performance.now() (C7).
const leftOf = ({ closesAt, now, receivedAt }: Timing) =>
  closesAt - now - Math.max(0, performance.now() - receivedAt);

// Whether the wheel is still turning, counted from its stamped clock. Nothing may name the result while spinning is
// true. It re-renders once, as the time is up. A state for the same spin.id only corrects the time left, another id
// starts over, and a wheel without a spin has landed. A spin that has landed here stays landed.
// The hook may stay mounted while its wheel goes away and comes back, with the very same state: the time left is read
// each time a clock is given, so it answers for now from the first render.
export function useSpin(wheel: Wheel | null | undefined): Spin {
  const [seen, setSeen] = useState<Seen>(() => ({ spins: new Map(), landed: new Set() }));
  const spin = wheel?.spin;
  const id = spin?.id;
  const closesAt = spin?.clock.closesAt;
  const now = spin?.clock.now;
  const limitMs = spin?.clock.limitMs;
  const receivedAt = spin?.clock.receivedAt;

  // Read once for each clock given, so that the answer holds between renders.
  const left = useMemo(
    () =>
      closesAt === undefined || now === undefined || receivedAt === undefined
        ? 0
        : leftOf({ closesAt, now, receivedAt }),
    [closesAt, now, receivedAt],
  );

  // Set while rendering, so that no render answers from what an earlier state said.
  if (wheel) {
    const which = wheelOf(wheel);
    const held = seen.spins.get(which);
    if (id !== undefined && id !== held) {
      setSeen({ ...seen, spins: new Map(seen.spins).set(which, id) });
    } else if (id === undefined && held !== undefined && !seen.landed.has(held)) {
      setSeen(withLanded(seen, held));
    }
  }

  useEffect(() => {
    if (id === undefined || closesAt === undefined || now === undefined) return;
    if (receivedAt === undefined) return;
    // setTimeout drops a fraction of a millisecond, so round up or the spin lands early.
    const wait = Math.ceil(Math.max(0, leftOf({ closesAt, now, receivedAt })));
    const timer = setTimeout(() => setSeen((before) => withLanded(before, id)), wait);
    return () => clearTimeout(timer);
  }, [id, closesAt, now, receivedAt]);

  if (id === undefined || limitMs === undefined || left <= 0 || seen.landed.has(id)) {
    return { spinning: false, elapsedMs: 0 };
  }
  return { spinning: true, elapsedMs: Math.max(0, limitMs - left) };
}
