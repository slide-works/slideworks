import { useT } from '../../i18n/useT';
import { SLIDE_CLOCK_TEST_IDS } from '../testIds';
import { ringLabel } from '../texts';
import type { RoundClock } from '../types';
import { useCountdown } from '../useCountdown';
import styles from './ClockRing.module.css';

// From here down the ring is orange. The number stays, so the colour is never the only sign.
const WARN_SECONDS = 5;

// The time left on an open round, top right of the slide: a ring that empties, with the whole seconds in it. It steps as
// useCountdown ticks, so once a second under reduced motion. Mount it only while there is a clock.
export function ClockRing({ clock }: { clock: RoundClock }) {
  const t = useT();
  const countdown = useCountdown(clock);
  if (countdown === null) return null;
  const { seconds, share } = countdown;
  return (
    <div
      role="img"
      aria-label={ringLabel(t, seconds)}
      data-testid={SLIDE_CLOCK_TEST_IDS.ring}
      data-tone={seconds <= WARN_SECONDS ? 'warn' : undefined}
      data-long={seconds >= 100 || undefined}
      className={styles.ring}
    >
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle className={styles.track} cx="50" cy="50" r="43" />
        {/* A round line cap would leave a dot on an empty ring. */}
        {share > 0 ? (
          <circle
            className={styles.left}
            cx="50"
            cy="50"
            r="43"
            pathLength="100"
            strokeDasharray={`${share * 100} 100`}
            transform="rotate(-90 50 50)"
          />
        ) : null}
      </svg>
      <b aria-hidden="true" data-testid={SLIDE_CLOCK_TEST_IDS.seconds} className={styles.seconds}>
        {seconds}
      </b>
    </div>
  );
}
