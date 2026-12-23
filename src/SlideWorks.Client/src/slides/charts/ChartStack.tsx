import type { ChartSlots } from '../slots';
import {
  DIGIT_EM,
  SERIES_COLORS,
  STACK_COLUMN,
  VALUE_FONT,
  quietFill,
  stackOrder,
  type Scale,
} from './geometry';
import { formatValue, stackTotal } from './scale';
import styles from './ChartStack.module.css';

type ChartStackProps = {
  series: ChartSlots['series'];
  slot: number;
  centre: (index: number) => number;
  y: Scale;
  // 0-based index of the highlighted series, if any.
  highlight?: number;
};

// Stacked columns: the series on top of each other from the zero line, in series order, except that the highlighted
// series goes first so it sits on the baseline. The total is written over the first and last column, when it fits
// the slot; when either would not fit, neither is written.
export function ChartStack({ series, slot, centre, y, highlight }: ChartStackProps) {
  const width = slot * STACK_COLUMN;
  const count = series[0]!.values.length;
  const order = stackOrder(series.length, highlight);
  const columns = Array.from({ length: count }, (_, i) => {
    let base = 0;
    const segments = order.map((j) => {
      const from = base;
      base += series[j]!.values[i]!;
      return { j, value: series[j]!.values[i]!, from, to: base };
    });
    return { i, total: stackTotal(series, i), segments };
  });
  const labelled = columns.filter(({ i }) => i === 0 || i === count - 1);
  const fits = labelled.every(
    ({ total }) => formatValue(total).length * VALUE_FONT * DIGIT_EM <= slot * 0.95,
  );
  return (
    <g>
      {columns.map(({ i, total, segments }) => {
        const ends = fits && (i === 0 || i === count - 1);
        return (
          <g key={i}>
            {segments.map((seg) =>
              seg.value === 0 ? null : (
                <rect
                  key={seg.j}
                  data-testid="chart-bar"
                  data-series={seg.j}
                  className={styles.segment}
                  x={centre(i) - width / 2}
                  y={y(seg.to)}
                  width={width}
                  height={y(seg.from) - y(seg.to)}
                  rx={4}
                  style={{
                    fill:
                      highlight === undefined ? SERIES_COLORS[seg.j] : quietFill(seg.j, highlight),
                  }}
                />
              ),
            )}
            {ends ? (
              <text
                data-testid="chart-total"
                className={styles.total}
                x={centre(i)}
                y={y(total) - 14}
              >
                {formatValue(total)}
              </text>
            ) : null}
          </g>
        );
      })}
    </g>
  );
}
