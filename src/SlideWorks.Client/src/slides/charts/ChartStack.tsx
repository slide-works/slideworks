import type { ChartSlots } from '../slots';
import { SERIES_COLORS, VALUE_FONT, DIGIT_EM, quietFill, type Scale } from './geometry';
import { formatValue } from './scale';
import styles from './ChartStack.module.css';

type ChartStackProps = {
  series: ChartSlots['series'];
  slot: number;
  centre: (index: number) => number;
  y: Scale;
  // 0-based index of the highlighted series, if any.
  highlight?: number;
};

// The width of a column in its slot.
const COLUMN = 0.62;

// Stacked columns: the series on top of each other from the zero line, the first at the bottom. The total is
// written over the first and last column, when it fits the slot.
export function ChartStack({ series, slot, centre, y, highlight }: ChartStackProps) {
  const width = slot * COLUMN;
  const count = series[0]!.values.length;
  const columns = Array.from({ length: count }, (_, i) => {
    let base = 0;
    const segments = series.map((s, j) => {
      const from = base;
      base += s.values[i]!;
      return { j, value: s.values[i]!, from, to: base };
    });
    return { i, total: base, segments };
  });
  return (
    <g>
      {columns.map(({ i, total, segments }) => {
        const label = formatValue(total);
        const ends = i === 0 || i === count - 1;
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
            {ends && label.length * VALUE_FONT * DIGIT_EM <= slot * 0.95 ? (
              <text
                data-testid="chart-total"
                className={styles.total}
                x={centre(i)}
                y={y(total) - 14}
              >
                {label}
              </text>
            ) : null}
          </g>
        );
      })}
    </g>
  );
}
