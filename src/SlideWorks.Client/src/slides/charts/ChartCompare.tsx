import { COMPARE_COLOR, type Scale } from './geometry';
import styles from './ChartCompare.module.css';

type ChartCompareProps = {
  values: number[];
  centre: (index: number) => number;
  y: Scale;
};

// The comparison line: thin, dotted and grey, with no points, so it reads as a reference and not as data. One
// continuous band in the slide's colour under the dots keeps it readable where it crosses a bar, and reads as one
// quiet line across bars and ground alike.
export function ChartCompare({ values, centre, y }: ChartCompareProps) {
  const d = values.map((v, i) => `${i === 0 ? 'M' : 'L'}${centre(i)},${y(v)}`).join(' ');
  return (
    <g>
      <path className={styles.band} d={d} />
      <path
        data-testid="chart-compare"
        className={styles.compare}
        style={{ stroke: COMPARE_COLOR }}
        d={d}
      />
    </g>
  );
}
