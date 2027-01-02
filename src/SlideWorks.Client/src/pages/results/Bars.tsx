import type { ReactNode } from 'react';
import styles from './Bars.module.css';
import { RESULTS_TEST_IDS as IDS } from './testIds';

export type BarRow = {
  key: string;
  label: string;
  value: ReactNode;
  // 0 to 1.
  share: number;
  // The other talk's bar, and the text that says which talk and how much.
  other?: { text: string; share: number };
};

const width = (share: number) => ({ width: `${share * 100}%` });

// The one drawing of a bar on the results page (SW-12 K9). The number is text; the bar's length only repeats it.
export function Bars({ rows }: { rows: BarRow[] }) {
  return (
    <ul className={styles.bars}>
      {rows.map(({ key, label, value, share, other }) => (
        <li key={key} className={styles.row} data-testid={IDS.bar}>
          <span className={styles.label} dir="auto" data-testid={IDS.barLabel}>
            {label}
          </span>
          <span className={styles.track} aria-hidden="true">
            <span className={styles.fill} style={width(share)} data-testid={IDS.barFill} />
            {other && (
              <span
                className={styles.otherFill}
                style={width(other.share)}
                data-testid={IDS.barOtherFill}
              />
            )}
          </span>
          <span className={styles.value}>
            <span data-testid={IDS.barValue}>{value}</span>
            {other && (
              <small className={styles.other} data-testid={IDS.barOther}>
                {other.text}
              </small>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}
