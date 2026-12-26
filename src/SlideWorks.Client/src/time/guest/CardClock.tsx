import { useState } from 'react';
import { useT } from '../../i18n/useT';
import { GUEST_CLOCK_TEST_IDS as IDS } from '../testIds';
import { secondsLeft, tenSecondsLeft } from '../texts';
import type { RoundClock } from '../types';
import { useCountdown } from '../useCountdown';

const SOON = 10;

// The time left on a guest's card: the seconds, and under them a bar that empties. Mount it only while there is a clock,
// keyed by the round, so each round is announced once. At 0 it only says so: the server's closed state locks the card.
// It has no box of its own: mount it as the last child of the kind label's row, which wraps while there is a clock. The
// seconds then stand at the right of that row and the bar takes the line below.
export function CardClock({ clock }: { clock: RoundClock }) {
  const t = useT();
  const countdown = useCountdown(clock)!;
  const { seconds, share } = countdown;
  // "10 seconds left" is said when the count comes down to it: never on a card that started below, nor after a jump past
  // it, and time added later doesn't say it again. The words are kept as said, so a language switch doesn't repeat them.
  const [above, setAbove] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  if (seconds > SOON && !above) setAbove(true);
  if (seconds <= SOON && above && said === null)
    setSaid(seconds >= SOON - 1 ? tenSecondsLeft(t) : '');

  return (
    <div data-testid={IDS.clock} className="contents">
      <p
        data-testid={IDS.seconds}
        className="font-head ml-auto text-[1rem] leading-none font-extrabold tracking-normal whitespace-nowrap normal-case tabular-nums"
      >
        {secondsLeft(t, seconds)}
      </p>
      <div
        aria-hidden
        data-testid={IDS.bar}
        className="h-[7px] w-full overflow-hidden rounded-full bg-(--sw-grid) forced-colors:border forced-colors:border-[CanvasText]"
      >
        <div
          className="h-full bg-(--sw-accent) forced-colors:bg-[CanvasText]"
          style={{ width: `${share * 100}%` }}
        />
      </div>
      <p aria-live="polite" data-testid={IDS.announce} className="sr-only">
        {said}
      </p>
    </div>
  );
}
