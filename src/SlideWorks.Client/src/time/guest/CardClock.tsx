import { useState } from 'react';
import { useT } from '../../i18n/useT';
import { GUEST_CLOCK_TEST_IDS as IDS } from '../testIds';
import { secondsLeft, tenSecondsLeft } from '../texts';
import type { RoundClock } from '../types';
import { useCountdown } from '../useCountdown';

const SOON = 10;

// The time left on a guest's card: a bar that empties, and the seconds beside it. Mount it only while there is a clock,
// keyed by the round, so each round is announced once. At 0 it only says so: the server's closed state locks the card.
export function CardClock({ clock }: { clock: RoundClock }) {
  const t = useT();
  const countdown = useCountdown(clock)!;
  const { seconds, share } = countdown;
  // "10 seconds left" is said when the count comes down to it, never on a card that started below, and time added later
  // doesn't say it again.
  const [above, setAbove] = useState(false);
  const [said, setSaid] = useState(false);
  if (seconds > SOON && !above) setAbove(true);
  if (seconds <= SOON && above && !said) setSaid(true);

  return (
    <div data-testid={IDS.clock} className="flex shrink-0 items-center gap-2 normal-case">
      <div
        aria-hidden
        data-testid={IDS.bar}
        className="h-[7px] min-w-0 flex-1 overflow-hidden rounded-full bg-(--sw-grid) forced-colors:border forced-colors:border-[CanvasText]"
      >
        <div
          className="h-full bg-(--sw-accent) forced-colors:bg-[CanvasText]"
          style={{ width: `${share * 100}%` }}
        />
      </div>
      <p
        data-testid={IDS.seconds}
        className="font-head text-[1rem] leading-none font-extrabold whitespace-nowrap tabular-nums"
      >
        {secondsLeft(t, seconds)}
      </p>
      <p aria-live="polite" data-testid={IDS.announce} className="sr-only">
        {said ? tenSecondsLeft(t) : ''}
      </p>
    </div>
  );
}
