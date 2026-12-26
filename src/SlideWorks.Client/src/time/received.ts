import type { RoundClock } from './types';

// Every place that takes a message or a response with a clock calls one of these as it arrives, and nowhere later: the
// stamp is what the countdown is counted from. A record without a clock is returned as it is (the same object).

// For a record with the clock on it: a poll's or open response's view, or a word-cloud or open-text event.
export function receivedClock<T extends { clock?: RoundClock }>(record: T): T {
  return record.clock === undefined
    ? record
    : { ...record, clock: { ...record.clock, receivedAt: performance.now() } };
}

// For a record that holds the clock on its activity: an audienceState or a guest's poll view.
export function receivedActivity<T extends { activity: { clock?: RoundClock } | null }>(
  record: T,
): T {
  return record.activity?.clock === undefined
    ? record
    : { ...record, activity: receivedClock(record.activity) };
}
