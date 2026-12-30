// The countdown's side of time/received.ts: every place that takes a state with a countdown stamps its clock as it
// arrives, and a window hands the countdown back with what is left of it at the moment of sending.
import { receivedClock } from '../time/received';
import type { Countdown, CountdownResume } from './types';

// For a record that holds a countdown: a presentation state, an audience state or a guest's view of one. Without a
// clock (no countdown, or one that is ready or paused) the record is returned as it is, the same object.
export function receivedCountdown<T extends { countdown?: Countdown }>(record: T): T {
  if (record.countdown === undefined) return record;
  const countdown = receivedClock(record.countdown);
  return countdown === record.countdown ? record : { ...record, countdown };
}

// A presenter's countdown as JoinPresentation's resume takes it (C4): leftMs for every state, in whole milliseconds as
// the hub binds it to a long, and no clock. The casts are of fields every presenter's countdown has (C3).
export function resumedCountdown(countdown: Countdown): CountdownResume {
  const { clock } = countdown;
  const resumed = {
    ...countdown,
    leftMs:
      clock === undefined
        ? countdown.leftMs
        : Math.floor(
            Math.max(
              0,
              clock.closesAt - clock.now - Math.max(0, performance.now() - clock.receivedAt),
            ),
          ),
  };
  delete resumed.clock;
  return resumed as CountdownResume;
}
