import { useContext, useRef } from 'react';
import { clockText } from '../../countdown/clockText';
import { SlideTimerContext } from '../../countdown/CountdownSource';
import { paused, ringName, timesUp, warnWords } from '../../countdown/texts';
import { useSawZero } from '../../countdown/useSawZero';
import { useSlideClock, type SlideClock } from '../../countdown/useSlideClock';
import { useT } from '../../i18n/useT';
import type { LayoutProps } from '../slots';
import type { TimerSlots } from '../slots/timer';
import { useFitText, type FitBudget } from '../useFitText';
import styles from './TimerLayout.module.css';
import { TIMER_SLIDE_TEST_IDS as IDS } from './timerTestIds';

const HOUR_MS = 3_600_000;

// "Time’s up" at 260 px on one line, smaller in a language where that is wider than the slide's words may be.
const UP_FIT: FitBudget = { start: 260, floor: 80, width: true };

function UpWords({ words }: { words: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useFitText(ref, UP_FIT, words);
  return (
    <div className={styles.upBox} aria-hidden="true">
      <span ref={ref} data-testid={IDS.time} className={styles.upWords}>
        {words}
      </span>
    </div>
  );
}

// The big digits and the bar under them that empties, or at zero the words. To a screen reader it is one picture with
// one name; what is drawn inside is hidden from it, and nothing is announced as it counts.
function Clock({ clock }: { clock: SlideClock }) {
  const t = useT();
  const { phase, seconds, share, limitMs, warnMs } = clock;
  const time = clockText(seconds);
  const up = phase === 'up';
  const state = up
    ? timesUp(t)
    : phase === 'paused'
      ? paused(t)
      : phase === 'last'
        ? warnWords(t, warnMs, true)
        : undefined;
  const name = [ringName(t, time), state].filter(Boolean).join(', ');

  return (
    <div role="img" aria-label={name} data-testid={IDS.clock} className={styles.clock}>
      {up ? (
        <UpWords words={timesUp(t)} />
      ) : (
        <>
          <div className={styles.digits} aria-hidden="true">
            {/* By the full length, so the size holds when 1:00:00 becomes 59:59. */}
            <p data-testid={IDS.time} className={styles.time} data-long={limitMs >= HOUR_MS}>
              {time}
            </p>
            {phase === 'paused' ? (
              <span data-testid={IDS.paused} className={styles.paused}>
                {paused(t)}
              </span>
            ) : null}
          </div>
          <div data-testid={IDS.bar} className={styles.bar} aria-hidden="true">
            <i className={styles.left} style={{ width: `${share * 100}%` }} />
          </div>
        </>
      )}
    </div>
  );
}

// The headline, the clock if there is one, and the line under it. At zero the done line takes the instruction's place.
function Drawing({
  slots,
  clock,
  pulse,
}: {
  slots: TimerSlots;
  clock: SlideClock | null;
  pulse?: boolean;
}) {
  const line = clock?.phase === 'up' ? (slots.done ?? slots.instruction) : slots.instruction;
  return (
    <div
      data-testid={IDS.root}
      data-phase={clock?.phase}
      data-pulse={pulse || undefined}
      className={`sw-layout ${styles.timer}`}
    >
      <h2 data-testid={IDS.headline} className={styles.headline}>
        {slots.headline}
      </h2>
      {clock !== null ? <Clock clock={clock} /> : null}
      {line !== undefined ? (
        <p data-testid={IDS.line} className={styles.line}>
          {line}
        </p>
      ) : null}
    </div>
  );
}

// Mounted only while the slide has a timer. No clock once the countdown is cleared.
function TimedDrawing({ slots }: { slots: TimerSlots }) {
  const clock = useSlideClock();
  const sawZero = useSawZero(clock?.phase);
  return <Drawing slots={slots} clock={clock} pulse={sawZero} />;
}

// A slide that is only a clock (dark, no chrome): the headline, the time, a bar and one line of instructions. At zero
// the whole slide turns red (the frame, from the stylesheet). A slide without a timer draws the two texts.
export function TimerLayout({ slots }: LayoutProps<'timer'>) {
  const { timer } = useContext(SlideTimerContext);
  return timer === undefined ? (
    <Drawing slots={slots} clock={null} />
  ) : (
    <TimedDrawing slots={slots} />
  );
}
