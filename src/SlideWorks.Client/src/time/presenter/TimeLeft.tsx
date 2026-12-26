import { PRESENTER_CLOCK_TEST_IDS } from '../testIds';
import type { RoundClock } from '../types';
import { useCountdown } from '../useCountdown';

// "42 s left", beside the state in the presenter's panel and on the phone remote. Mount it only while there is a clock.
export function TimeLeft({ clock }: { clock: RoundClock }) {
  const countdown = useCountdown(clock);
  if (countdown === null) return null;
  return (
    <span
      data-testid={PRESENTER_CLOCK_TEST_IDS.left}
      className="text-xs font-semibold whitespace-nowrap text-slate-100 tabular-nums"
    >
      {countdown.seconds} s left
    </span>
  );
}
