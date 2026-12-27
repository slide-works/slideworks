import type { RoundClock } from './types';

// Every place that takes a message or a response with a clock calls one of these as it arrives, and nowhere later: the
// stamp is what the countdown is counted from. A record without a clock is returned as it is (the same object).

// What can be timed on a record: a round's clock, and a quiz's part, whose opensInMs counts from its now.
type Timed = { clock?: RoundClock; quiz?: { now?: number } };

// For a record with the clock on it: a poll's or open response's view, or a word-cloud or open-text event. A quiz's part
// is stamped too.
export function receivedClock<T extends Timed>(record: T): T {
  if (record.clock === undefined && record.quiz === undefined) return record;
  const receivedAt = performance.now();
  return {
    ...record,
    ...(record.clock && { clock: { ...record.clock, receivedAt } }),
    ...(record.quiz && { quiz: { ...record.quiz, receivedAt } }),
  };
}

// For a record that holds them on its activity: an audienceState or a guest's poll view.
export function receivedActivity<T extends { activity: Timed | null }>(record: T): T {
  if (record.activity === null) return record;
  const activity = receivedClock(record.activity);
  return activity === record.activity ? record : { ...record, activity };
}
