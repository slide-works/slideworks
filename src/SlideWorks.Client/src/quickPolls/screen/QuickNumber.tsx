import { scaleOf } from '../../questions/slides/guess/scale';
import type { PollScreen } from '../../slides/PollContext';
import styles from './QuickOverlay.module.css';
import { QUICK_SCREEN_TEST_IDS as IDS } from './testIds';
import { written } from './words';

// The middle answer over the spread of the numbers, between the lowest and the highest.
export function QuickNumber({ screen }: { screen: PollScreen }) {
  const ask = screen.ask?.type === 'guess' ? screen.ask : null;
  const results = screen.results?.type === 'guess' ? screen.results : null;
  if (ask === null || screen.counts === null || results === null)
    return (
      <p data-testid={IDS.hiddenNote} className={styles.waiting}>
        Results show when the poll closes
      </p>
    );

  const { lowest, highest } = ask;
  const { bins, middle } = results;
  const { span } = scaleOf(lowest, highest, bins);
  const tallest = Math.max(1, ...bins.map((bin) => bin.count));
  return (
    <div className={styles.number}>
      <p data-testid={IDS.middle} className={styles.middle}>
        Middle answer: {middle === null ? '–' : written(middle)}
      </p>
      <div className={styles.bins}>
        {bins.map((bin) => {
          if (bin.count === 0) return null;
          const { left, right } = span(bin);
          return (
            <i
              key={bin.from}
              data-testid={IDS.bin}
              style={{
                // Anchored on the right, so a narrow last bin grows to the left and stays on the axis.
                right: `calc(${(1 - right) * 100}% + 4px)`,
                width: `max(8px, ${(right - left) * 100}% - 7px)`,
                height: `${(bin.count / tallest) * 96}%`,
              }}
            />
          );
        })}
      </div>
      <p data-testid={IDS.axis} className={styles.axis}>
        <span>{written(lowest)}</span>
        <span>{written(highest)}</span>
      </p>
    </div>
  );
}
