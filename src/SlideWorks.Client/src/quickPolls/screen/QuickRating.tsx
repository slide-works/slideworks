import type { PollScreen } from '../../slides/PollContext';
import { QuickBars } from './QuickBars';
import styles from './QuickOverlay.module.css';
import { QUICK_SCREEN_TEST_IDS as IDS } from './testIds';
import { percentOf } from './words';

// The big average beside a bar for each step, the highest first. `results` is there only while the room may see them.
export function QuickRating({ screen }: { screen: PollScreen }) {
  const ask = screen.ask?.type === 'scales' ? screen.ask : null;
  if (ask === null) return null;
  const results = screen.results?.type === 'scales' ? screen.results.rows[0] : undefined;
  const hidden = screen.counts === null;
  const steps = Array.from({ length: ask.max - ask.min + 1 }, (_, i) => ask.max - i);
  return (
    <div className={styles.rating}>
      <p data-testid={IDS.average} className={styles.average}>
        <b>{hidden ? '?' : (results?.average?.toFixed(1) ?? '–')}</b>
        <small>{hidden ? 'hidden until it closes' : `average of ${ask.max}`}</small>
      </p>
      <QuickBars
        size="stars"
        rows={steps.map((step) => ({
          label: `${step} ★`,
          percent:
            hidden || results === undefined
              ? null
              : percentOf(results.counts[step - ask.min] ?? 0, screen.answered),
        }))}
      />
    </div>
  );
}
