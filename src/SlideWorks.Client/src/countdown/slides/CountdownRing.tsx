import { useRef, useState } from 'react';
import { useT } from '../../i18n/useT';
import { useFitText, type FitBudget } from '../../slides/useFitText';
import { clockText } from '../clockText';
import { pausedLower, ringName, timesUp, warnWords } from '../texts';
import { useSlideClock, type SlideClock } from '../useSlideClock';
import styles from './CountdownRing.module.css';
import { SLIDE_COUNTDOWN_TEST_IDS as IDS } from './testIds';

const HOUR_SECONDS = 3600;

// The words in the red disc: 31 px on at most two lines, smaller in a language with a word too long for that
// (Portuguese "esgotado").
const UP_FIT: FitBudget = { start: 31, floor: 20, lines: 2, lineHeight: 1.1, width: true };

function UpWords({ words }: { words: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useFitText(ref, UP_FIT, words);
  return (
    <span ref={ref} className={styles.upWords}>
      {words}
    </span>
  );
}

// True once the ring has seen the time run out: a step from running or last to up. A slide first drawn at zero, or one
// that only now learns its countdown is up, has not seen it.
function useSawZero(phase: SlideClock['phase'] | undefined): boolean {
  const [seen, setSeen] = useState({ phase, sawZero: false });
  if (seen.phase !== phase) {
    const sawZero = phase === 'up' && (seen.phase === 'running' || seen.phase === 'last');
    setSeen({ phase, sawZero });
    return sawZero;
  }
  return seen.sawZero;
}

// The countdown of the slide being drawn (SW-614 C5): a ring that empties with the time in it, and under it the timer's
// label and the state. Mount it only on a slide with a timer; it draws nothing once the countdown is cleared.
export function CountdownRing() {
  const t = useT();
  const clock = useSlideClock();
  const sawZero = useSawZero(clock?.phase);
  if (clock === null) return null;

  const { phase, seconds, share, label, warnMs } = clock;
  const time = clockText(seconds);
  const up = phase === 'up';
  const state =
    phase === 'paused' ? pausedLower(t) : phase === 'last' ? warnWords(t, warnMs, true) : undefined;
  const name = [ringName(t, time), label, up ? timesUp(t) : state].filter(Boolean).join(', ');

  return (
    <div
      role="img"
      aria-label={name}
      data-testid={IDS.ring}
      data-phase={phase}
      data-long={seconds >= HOUR_SECONDS || undefined}
      className={styles.clock}
    >
      <div className={styles.face} data-pulse={sawZero || undefined}>
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <circle className={styles.track} cx="50" cy="50" r="43" />
          {/* A round line cap would leave a dot on an empty ring. */}
          {!up && share > 0 ? (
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
        <b data-testid={IDS.time} className={styles.time}>
          {up ? <UpWords words={timesUp(t)} /> : time}
        </b>
      </div>
      {label !== undefined || state !== undefined ? (
        <p data-testid={IDS.line} className={styles.line}>
          {label !== undefined ? (
            <span data-testid={IDS.label} className={styles.label}>
              {label}
            </span>
          ) : null}
          {state !== undefined ? (
            <span className={styles.state}>
              {label !== undefined ? ' · ' : null}
              <span data-testid={IDS.state}>{state}</span>
            </span>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}
