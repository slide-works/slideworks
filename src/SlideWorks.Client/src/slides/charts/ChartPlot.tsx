import { useId } from 'react';
import type { ChartSlots } from '../slots';
import { spreadLabels } from '../../drawings/chartBase';
import { ChartBars } from './ChartBars';
import { ChartCompare } from './ChartCompare';
import { ChartLines } from './ChartLines';
import { ChartMarker } from './ChartMarker';
import { ChartNames, type PlotName } from './ChartNames';
import { ChartStack } from './ChartStack';
import { chartDescription, chartTitle } from './describeChart';
import { DIGIT_EM, FONT, LABEL_EM, PLOT_HEIGHT, RIGHT, TOP, UNIT_EM, quietFill } from './geometry';
import { SWATCH, nameHeight, namesMargin } from './names';
import { linear, niceTicks, tickLabels, valueRange } from './scale';
import styles from './ChartPlot.module.css';

const TILT = (35 * Math.PI) / 180;

type ChartPlotProps = Pick<
  ChartSlots,
  'kind' | 'xLabels' | 'series' | 'yUnit' | 'marker' | 'highlight' | 'compare'
> & {
  width: number;
};

// A hand-drawn line or bar chart (D18) in an SVG of `width` × PLOT_HEIGHT
// canvas px: round y ticks with grid lines, one slot per x label, grouped bars
// or lines with points, an optional dashed marker, and SVG text labels. When
// the x labels are too long for their slots they tilt 35°. Its title and
// description carry the data in plain text for screen readers.
export function ChartPlot({
  kind,
  xLabels,
  series,
  yUnit,
  marker,
  highlight,
  compare,
  width: canvas,
}: ChartPlotProps) {
  const id = useId();
  const { low, high } = valueRange(kind, series, compare);
  const ticks = niceTicks(low, high);
  const lit = highlight === undefined ? undefined : highlight - 1;
  // Names on the plot: the series when one is highlighted (no legend then), and the comparison line. Each sits at
  // the end of what it names, so the plot keeps a margin for them; without any, the margin is the old one.
  const columns = kind !== 'line';
  const named = [
    ...(lit === undefined ? [] : series.map((s) => s.name)),
    ...(compare ? [compare.name] : []),
  ];
  const margin =
    named.length === 0 ? 0 : namesMargin(named, columns && lit !== undefined ? SWATCH + 10 : 0);
  const right = RIGHT + margin;
  const width = canvas;
  const labels = tickLabels(ticks);

  const count = xLabels.length;
  const labelWidth = Math.max(...xLabels.map((l) => l.length)) * FONT * LABEL_EM;
  // The axis is wide enough for the tick labels and for the unit above them,
  // both end-anchored 16 px left of the plot, so neither runs past x 0.
  const axisWidth = Math.max(
    60,
    Math.max(...labels.map((l) => l.length)) * FONT * DIGIT_EM + 20,
    (yUnit ?? '').length * FONT * UNIT_EM + 20,
  );
  const straightSlot = (width - axisWidth - right) / count;
  const tilt = labelWidth > straightSlot - 12;
  // A tilted first label reaches left of its slot's centre by its length, and
  // by its glyphs' height, turned 35°; the plot moves right until it clears
  // the slide's edge.
  const reach = labelWidth * Math.cos(TILT) + FONT * Math.sin(TILT) + 4;
  const left = tilt
    ? Math.max(axisWidth, (reach - (width - right) / (2 * count)) / (1 - 1 / (2 * count)))
    : axisWidth;
  const slot = (width - left - right) / count;
  const bottom = PLOT_HEIGHT - (tilt ? labelWidth * Math.sin(TILT) + FONT + 16 : FONT + 24);
  const y = linear(ticks.lo, ticks.hi, bottom, TOP);
  const centre = (index: number) => left + (index + 0.5) * slot;
  // Names start 24 px past the last line point or column; the grid stops 12 px short of them.
  const nameX =
    centre(count - 1) + (kind === 'line' ? 0 : slot * (kind === 'stacked' ? 0.31 : 0.35)) + 24;
  const gridEnd = named.length > 0 ? nameX - 12 : width - right;
  const described = { kind, xLabels, series, yUnit, marker, highlight, compare };

  return (
    <svg
      data-testid="chart-plot"
      className={styles.plot}
      viewBox={`0 0 ${width} ${PLOT_HEIGHT}`}
      preserveAspectRatio="xMinYMin meet"
      role="img"
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-desc`}
    >
      <title id={`${id}-title`}>{chartTitle(described)}</title>
      <desc id={`${id}-desc`}>{chartDescription(described)}</desc>
      {ticks.values.map((tick, i) => (
        <g key={i}>
          <line
            className={tick === 0 ? styles.axis : styles.grid}
            x1={left}
            x2={gridEnd}
            y1={y(tick)}
            y2={y(tick)}
          />
          <text data-testid="chart-tick" className={styles.tick} x={left - 16} y={y(tick) + 8}>
            {labels[i]}
          </text>
        </g>
      ))}
      {yUnit !== undefined ? (
        <text data-testid="chart-unit" className={styles.tick} x={left - 16} y={TOP - 30}>
          {yUnit}
        </text>
      ) : null}
      {kind === 'bar' ? (
        <ChartBars series={series} slot={slot} centre={centre} y={y} highlight={lit} />
      ) : kind === 'stacked' ? (
        <ChartStack series={series} slot={slot} centre={centre} y={y} highlight={lit} />
      ) : (
        <ChartLines series={series} centre={centre} y={y} highlight={lit} />
      )}
      {compare !== undefined ? (
        <ChartCompare values={compare.values} centre={centre} y={y} />
      ) : null}
      {named.length > 0 ? (
        <ChartNames names={plotNames({ kind, series, compare, lit, nameX, y, bottom, named })} />
      ) : null}
      {xLabels.map((label, i) => (
        <text
          key={i}
          data-testid="chart-x-label"
          className={tilt ? styles.tilted : styles.label}
          x={tilt ? centre(i) + 6 : centre(i)}
          y={tilt ? bottom + 26 : bottom + 36}
          transform={tilt ? `rotate(-35 ${centre(i) + 6} ${bottom + 26})` : undefined}
        >
          {label}
        </text>
      ))}
      {marker !== undefined ? (
        <ChartMarker
          x={left + (marker.x - 0.5) * slot}
          label={marker.label}
          bottom={bottom}
          plotRight={gridEnd}
        />
      ) : null}
    </svg>
  );
}

type NamesArgs = {
  kind: ChartPlotProps['kind'];
  series: ChartPlotProps['series'];
  compare: ChartPlotProps['compare'];
  lit: number | undefined;
  nameX: number;
  y: (value: number) => number;
  bottom: number;
  named: string[];
};

// Where each name goes: a line's name at its last point, a column's beside the last column at the middle of the
// bar or segment, the comparison line's at its last point. Names are pushed apart so none touches the next.
function plotNames({
  kind,
  series,
  compare,
  lit,
  nameX: x,
  y,
  bottom,
  named,
}: NamesArgs): PlotName[] {
  const last = series[0]!.values.length - 1;
  const wanted: Omit<PlotName, 'y'>[] = [];
  const ys: number[] = [];
  if (lit !== undefined) {
    let base = 0;
    series.forEach((s, j) => {
      const v = s.values[last]!;
      const swatch = kind === 'line' ? undefined : quietFill(j, lit);
      const at = kind === 'line' ? y(v) : kind === 'stacked' ? y(base + v / 2) : y(v / 2);
      base += v;
      ys.push(at);
      wanted.push({ x, name: s.name, tone: j === lit ? 'accent' : 'quiet', swatch });
    });
  }
  if (compare !== undefined) {
    ys.push(y(compare.values[last]!));
    wanted.push({ x, name: compare.name, tone: 'quiet' });
  }
  const placed = spreadLabels(ys, nameHeight(named), { min: TOP - 20, max: bottom });
  return wanted.map((w, i) => ({ ...w, y: placed[i]! }));
}
