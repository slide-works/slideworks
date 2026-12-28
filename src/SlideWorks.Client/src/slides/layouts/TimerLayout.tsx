import { clockText } from '../../countdown/clockText';
import type { SlideTimer } from '../../countdown/types';
import type { LayoutProps } from '../slots';
import styles from './TimerLayout.module.css';

export type CountdownTone = 'accent' | 'last';

// The big digits and the bar under them that empties: time is the digits' text
// (25:00, 1:25:00), share the part of the length still left, 0 to 1.
function Countdown({ time, share, tone }: { time: string; share: number; tone: CountdownTone }) {
  // From one hour there are two colons, and the digits are set smaller to stay on the slide.
  const long = time.split(':').length > 2;
  return (
    <>
      <p data-testid="timer-time" className={styles.time} data-tone={tone} data-long={long}>
        {time}
      </p>
      <div data-testid="timer-bar" className={styles.bar} data-tone={tone} aria-hidden="true">
        <i className={styles.left} style={{ width: `${share * 100}%` }} />
      </div>
    </>
  );
}

// A slide that is only a clock (dark, no chrome): the headline, the time, a bar
// and one line of instructions. A slide without a timer draws the two texts.
// The done slot shows at zero, which a standing clock never reaches.
export function TimerLayout({
  slots,
  timer,
}: LayoutProps<'timer'> & { timer?: Pick<SlideTimer, 'limitMs'> }) {
  // TODO: the live clock comes with useSlideClock; until then the time stands still at the full length.
  return (
    <div data-testid="layout-timer" className={`sw-layout ${styles.timer}`}>
      <h2 data-testid="timer-headline" className={styles.headline}>
        {slots.headline}
      </h2>
      {timer !== undefined ? (
        <Countdown time={clockText(Math.ceil(timer.limitMs / 1000))} share={1} tone="accent" />
      ) : null}
      {slots.instruction !== undefined ? (
        <p data-testid="timer-line" className={styles.line}>
          {slots.instruction}
        </p>
      ) : null}
    </div>
  );
}
