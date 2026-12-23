import type { ChartSlots } from '../slots';
import { DIGIT_EM, SERIES_COLORS, VALUE_FONT, quietFill, type Scale } from './geometry';
import { formatValue } from './scale';
import styles from './ChartBars.module.css';

type ChartBarsProps = {
  series: ChartSlots['series'];
  slot: number;
  centre: (index: number) => number;
  y: Scale;
  // 0-based index of the highlighted series: the accent, the others grey; only its values are written.
  highlight?: number;
};

// The bars of a bar chart: one group per x slot, one bar per series, from the
// zero line to the value. A single series also shows each value over its bar,
// when the label fits the slot.
export function ChartBars({ series, slot, centre, y, highlight }: ChartBarsProps) {
  const group = slot * 0.7;
  const gap = series.length > 1 ? 6 : 0;
  const bar = (group - gap * (series.length - 1)) / series.length;
  const valueWidth = series.length === 1 ? slot * 0.95 : bar * 1.5;
  return (
    <g>
      {series.map((s, j) =>
        s.values.map((value, i) => {
          const x = centre(i) - group / 2 + j * (bar + gap);
          const top = Math.min(y(value), y(0));
          const label = formatValue(value);
          return (
            <g key={`${j}-${i}`}>
              <rect
                data-testid="chart-bar"
                data-series={j}
                x={x}
                y={top}
                width={bar}
                height={Math.abs(y(value) - y(0))}
                rx={Math.min(6, bar / 2)}
                style={{
                  fill: highlight === undefined ? SERIES_COLORS[j] : quietFill(j, highlight),
                }}
              />
              {(series.length === 1 || highlight === j) &&
              label.length * VALUE_FONT * DIGIT_EM <= valueWidth ? (
                <text
                  data-testid="chart-value"
                  className={styles.value}
                  x={x + bar / 2}
                  y={value >= 0 ? y(value) - 12 : y(value) + VALUE_FONT + 6}
                >
                  {label}
                </text>
              ) : null}
            </g>
          );
        }),
      )}
    </g>
  );
}
