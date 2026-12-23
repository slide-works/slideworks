import type { ChartSlots } from '../slots';
import { SERIES_COLORS, quietFill, type Scale } from './geometry';
import styles from './ChartLines.module.css';

type ChartLinesProps = {
  series: ChartSlots['series'];
  centre: (index: number) => number;
  y: Scale;
  // 0-based index of the highlighted series: it is drawn last, thick and in the accent, and the others are thin and
  // grey. Every line then ends in one dot and has no points.
  highlight?: number;
  // With a highlight, which lines to draw: the quiet ones or the highlighted one. ChartPlot draws the comparison
  // line between the two, so it can never cover the highlighted line.
  only?: 'quiet' | 'highlighted';
};

// The lines of a line chart: one per series, through a point at each x slot.
export function ChartLines({ series, centre, y, highlight, only }: ChartLinesProps) {
  if (highlight !== undefined) {
    const order = series
      .map((_, j) => j)
      .filter((j) => only === undefined || (only === 'highlighted') === (j === highlight));
    return (
      <g>
        {order.map((j) => {
          const s = series[j]!;
          const main = j === highlight;
          const colour = quietFill(j, highlight);
          const last = s.values.length - 1;
          return (
            <g key={j} style={{ fill: colour, stroke: colour }}>
              <path
                data-testid="chart-line"
                data-series={j}
                data-highlight={main ? 'true' : undefined}
                className={styles.line}
                style={{ strokeWidth: main ? 7 : 4 }}
                d={s.values.map((v, i) => `${i === 0 ? 'M' : 'L'}${centre(i)},${y(v)}`).join(' ')}
              />
              <circle
                data-testid="chart-point"
                className={styles.point}
                cx={centre(last)}
                cy={y(s.values[last]!)}
                r={main ? 11 : 8}
              />
            </g>
          );
        })}
      </g>
    );
  }
  return (
    <g>
      {series.map((s, j) => (
        <g key={j} style={{ fill: SERIES_COLORS[j], stroke: SERIES_COLORS[j] }}>
          <path
            data-testid="chart-line"
            data-series={j}
            className={styles.line}
            d={s.values.map((v, i) => `${i === 0 ? 'M' : 'L'}${centre(i)},${y(v)}`).join(' ')}
          />
          {s.values.map((v, i) => (
            <circle
              key={i}
              data-testid="chart-point"
              className={styles.point}
              cx={centre(i)}
              cy={y(v)}
              r={7}
            />
          ))}
        </g>
      ))}
    </g>
  );
}
