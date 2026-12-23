import { COMPARE_COLOR, type Scale } from './geometry';
import styles from './ChartCompare.module.css';

type ChartCompareProps = {
  values: number[];
  centre: (index: number) => number;
  y: Scale;
};

// The comparison line: thin, dashed and grey, with no points, so it reads as a reference and not as data.
export function ChartCompare({ values, centre, y }: ChartCompareProps) {
  return (
    <path
      data-testid="chart-compare"
      className={styles.compare}
      style={{ stroke: COMPARE_COLOR }}
      d={values.map((v, i) => `${i === 0 ? 'M' : 'L'}${centre(i)},${y(v)}`).join(' ')}
    />
  );
}
