import type { ChartSlots } from '../slots';
import { BAR_GROUP, DIGIT_EM, SERIES_COLORS, VALUE_FONT, quietFill, type Scale } from './geometry';
import { formatValue } from './scale';
import styles from './ChartBars.module.css';

type ChartBarsProps = {
  series: ChartSlots['series'];
  slot: number;
  centre: (index: number) => number;
  y: Scale;
  // 0-based index of the highlighted series: the accent, the others quiet; only its values are written.
  highlight?: number;
  // Whether the chart has a comparison line, which like a highlight puts the values under the whole-chart rule.
  compared?: boolean;
  // The marker's x, in slots as the chart takes it: the bars before it are drawn lighter.
  markerX?: number;
};

type Placed = { j: number; i: number; x: number; value: number; label: string };

// Where each bar goes: one group per x slot, one bar per series, 6 px apart.
function geometry(series: ChartSlots['series'], slot: number) {
  const group = slot * BAR_GROUP;
  const gap = series.length > 1 ? 6 : 0;
  const bar = (group - gap * (series.length - 1)) / series.length;
  return { group, gap, bar };
}

// The bars of a bar chart, from the zero line to the value. Values are not here: ChartBarValues draws them after
// everything else, so nothing covers a digit.
export function ChartBars({ series, slot, centre, y, highlight, markerX }: ChartBarsProps) {
  const { group, gap, bar } = geometry(series, slot);
  // A highlight has its own quiet colours, so the marker then changes nothing.
  const before = (i: number) => highlight === undefined && markerX !== undefined && i + 1 < markerX;
  const fillOf = (j: number, i: number) => {
    if (highlight !== undefined) return quietFill(j, highlight);
    return before(i)
      ? `color-mix(in srgb, ${SERIES_COLORS[j]} 35%, var(--sw-paper))`
      : SERIES_COLORS[j];
  };
  return (
    <g>
      {series.map((s, j) =>
        s.values.map((value, i) => (
          <rect
            key={`${j}-${i}`}
            data-testid="chart-bar"
            data-series={j}
            x={centre(i) - group / 2 + j * (bar + gap)}
            y={Math.min(y(value), y(0))}
            width={bar}
            height={Math.abs(y(value) - y(0))}
            rx={Math.min(6, bar / 2)}
            data-before={before(i) ? 'true' : undefined}
            style={{ fill: fillOf(j, i) }}
          />
        )),
      )}
    </g>
  );
}

// The values over the bars: a single series writes every one, a highlighted chart only the highlighted series'.
// A chart that has a highlight or a comparison line writes them all or none: when one would not fit its bar's own
// width, clear of the neighbours, none are written (the description still says every number). Each gets an
// outline in the slide's colour, so the dotted comparison line passing behind it cannot hide a digit.
export function ChartBarValues({ series, slot, centre, y, highlight, compared }: ChartBarsProps) {
  const { group, gap, bar } = geometry(series, slot);
  const whole = highlight !== undefined || compared === true;
  const room = series.length === 1 ? slot * 0.95 : whole ? bar : bar * 1.5;
  const placed: Placed[] = [];
  series.forEach((s, j) => {
    if (series.length !== 1 && highlight !== j) return;
    s.values.forEach((value, i) =>
      placed.push({
        j,
        i,
        value,
        x: centre(i) - group / 2 + j * (bar + gap) + bar / 2,
        label: formatValue(value),
      }),
    );
  });
  const fits = (p: Placed) => p.label.length * VALUE_FONT * DIGIT_EM <= room;
  const shown = whole ? (placed.every(fits) ? placed : []) : placed.filter(fits);
  return (
    <g>
      {shown.map((p) => (
        <text
          key={`${p.j}-${p.i}`}
          data-testid="chart-value"
          className={whole ? styles.outlined : styles.value}
          x={p.x}
          y={p.value >= 0 ? y(p.value) - 12 : y(p.value) + VALUE_FONT + 6}
        >
          {p.label}
        </text>
      ))}
    </g>
  );
}
