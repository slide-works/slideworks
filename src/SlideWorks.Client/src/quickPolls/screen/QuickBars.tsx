import styles from './QuickOverlay.module.css';
import { quickScreenBarTestId, quickScreenPercentTestId, quickScreenRowTestId } from './testIds';

// One row each: its text, its track and its percentage. A null share is a result the room may not see: the track is
// hatched, and there is no bar and no number.
export function QuickBars({
  rows,
  size,
}: {
  rows: { label: string; percent: number | null }[];
  // Sets the label column's width and the rows' height (the CSS module).
  size: 'letters' | 'words' | 'long' | 'stars';
}) {
  return (
    <ol
      className={styles.bars}
      data-size={size}
      data-rows={rows.length > 4 ? 'many' : rows.length < 3 ? 'few' : 'some'}
    >
      {rows.map(({ label, percent }, position) => (
        <li key={position} data-testid={quickScreenRowTestId(position)} className={styles.row}>
          <span dir="auto" className={styles.label}>
            {label}
          </span>
          <span className={percent === null ? `${styles.track} ${styles.hatched}` : styles.track}>
            {percent === null ? null : (
              <i
                data-testid={quickScreenBarTestId(position)}
                className={styles.bar}
                style={{ width: `${Math.min(percent, 100)}%` }}
              />
            )}
          </span>
          <span data-testid={quickScreenPercentTestId(position)} className={styles.percent}>
            {percent === null ? null : `${percent}%`}
          </span>
        </li>
      ))}
    </ol>
  );
}
