import { useId } from 'react';
import type { ChartSlots } from '../slots';
import { spreadLabels } from '../../drawings/chartBase';
import { ChartBarValues, ChartBars } from './ChartBars';
import { ChartCompare } from './ChartCompare';
import { ChartLines } from './ChartLines';
import { ChartMarker } from './ChartMarker';
import { ChartNames, nameText, type PlotName } from './ChartNames';
import { ChartStack } from './ChartStack';
import { chartDescription, chartTitle } from './describeChart';
import {
  BAND_ON_COLUMNS,
  BAND_ON_LINES,
  BAR_GROUP,
  DIGIT_EM,
  FONT,
  LABEL_EM,
  PLOT_HEIGHT,
  RIGHT,
  SERIES_COLORS,
  STACK_COLUMN,
  TOP,
  UNIT_EM,
  quietFill,
  stackOrder,
} from './geometry';
import { NAME_GAP, SWATCH, lineWidth, nameBlock, namesMargin } from './names';
import { lastValueText, linear, niceTicks, tickLabels, valueRange } from './scale';
import styles from './ChartPlot.module.css';

const TILT = (35 * Math.PI) / 180;

// The names may take this share of the plot's width; the highlighted line's last value is written in front of its
// name only while they still do.
const NAMES_SHARE = 0.3;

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
//
// Drawn back to front. Bars: columns, the comparison line's band and dots, then the values. Lines: the comparison
// line with its band, then the quiet lines, then the highlighted line with its end dot. So nothing covers a digit,
// and no line, point or end dot of any series is ever hidden behind the comparison line.
export function ChartPlot({
  kind,
  xLabels,
  series,
  yUnit,
  marker,
  highlight,
  compare,
  width,
}: ChartPlotProps) {
  const id = useId();
  const { low, high } = valueRange(kind, series, compare);
  const ticks = niceTicks(low, high);
  const lit = highlight === undefined ? undefined : highlight - 1;
  // Names on the plot: the series when one is highlighted (no legend then), and the comparison line. Each sits at
  // the end of what it names, so the plot keeps room for them; without any, the plot is as it always was.
  const columns = kind !== 'line';
  const lastValue =
    kind === 'line' && lit !== undefined
      ? lastValueText(series[lit]!.values[series[lit]!.values.length - 1]!, ticks, yUnit)
      : undefined;
  // One series against a comparison and no highlight: the comparison's name beside the data line's end would read as
  // the data line's own, so the series is named too. It is not a highlight: only the name is written.
  const lone = lit === undefined && compare !== undefined && series.length === 1;
  const nameList = [
    ...(lit === undefined && !lone ? [] : series.map((s) => s.name)),
    ...(compare ? [compare.name] : []),
  ];
  const extra = columns && (lit !== undefined || lone) ? SWATCH + 10 : 0;
  const plain = nameList.length === 0 ? 0 : namesMargin(nameList, extra);
  const withValue =
    lastValue === undefined ? plain : namesMargin(withValues(nameList, lit!, lastValue), extra);
  const shownValue =
    lastValue !== undefined && withValue <= width * NAMES_SHARE ? lastValue : undefined;
  const room = shownValue === undefined ? plain : withValue;
  const labels = tickLabels(ticks);

  const count = xLabels.length;
  // A chart with names measures its x labels by the same per-character widths as the names, which errs wide and
  // counts a Chinese or Japanese character as a whole em; one without keeps the old estimate, so it draws as it did.
  const named = nameList.length > 0;
  const counted = Math.max(...xLabels.map((l) => l.length)) * FONT * LABEL_EM;
  const labelWidth = named
    ? Math.max(counted, ...xLabels.map((l) => lineWidth(l) * FONT))
    : counted;
  // The axis is wide enough for the tick labels and for the unit above them,
  // both end-anchored 16 px left of the plot, so neither runs past x 0.
  const axisWidth = Math.max(
    60,
    Math.max(...labels.map((l) => l.length)) * FONT * DIGIT_EM + 20,
    (yUnit ?? '').length * FONT * UNIT_EM + 20,
  );
  // How far the last line point or column reaches right of its slot's centre, in slots.
  const reach = kind === 'line' ? 0 : (kind === 'stacked' ? STACK_COLUMN : BAR_GROUP) / 2;
  // With names, the plot ends where the longest name does: from the plot's left edge to the names' start is
  // `span` slots, and `bound` is where the names' room begins. Without, the slots fill the width as they always did.
  const span = named ? count - 0.5 + reach : count;
  const bound = named ? width - RIGHT - room : width - RIGHT;
  const slotAt = (from: number) => (named ? (bound - from) / span : (width - from - RIGHT) / count);
  const tilt = labelWidth > slotAt(axisWidth) - 12;
  // A tilted first label reaches left of its slot's centre by its length, and
  // by its glyphs' height, turned 35°; the plot moves right until it clears
  // the slide's edge.
  const tiltReach = labelWidth * Math.cos(TILT) + FONT * Math.sin(TILT) + 4;
  const left = tilt
    ? Math.max(axisWidth, (tiltReach - bound / (2 * span)) / (1 - 1 / (2 * span)))
    : axisWidth;
  const slot = slotAt(left);
  const bottom = PLOT_HEIGHT - (tilt ? labelWidth * Math.sin(TILT) + FONT + 16 : FONT + 24);
  const y = linear(ticks.lo, ticks.hi, bottom, TOP);
  const centre = (index: number) => left + (index + 0.5) * slot;
  // Names start NAME_GAP past the last line point or column; the grid stops 12 px short of them.
  const nameX = centre(count - 1) + reach * slot + NAME_GAP;
  const gridEnd = named ? nameX - 12 : width - RIGHT;
  const described = { kind, xLabels, series, yUnit, marker, highlight, compare };
  const compared = compare !== undefined;
  const compareLine = compared ? (
    <ChartCompare
      values={compare.values}
      centre={centre}
      y={y}
      band={kind === 'bar' ? BAND_ON_COLUMNS : BAND_ON_LINES}
    />
  ) : null;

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
        <>
          <ChartBars
            series={series}
            slot={slot}
            centre={centre}
            y={y}
            highlight={lit}
            markerX={marker?.x}
          />
          {compareLine}
          <ChartBarValues
            series={series}
            slot={slot}
            centre={centre}
            y={y}
            highlight={lit}
            compared={compared}
          />
        </>
      ) : kind === 'stacked' ? (
        <ChartStack series={series} slot={slot} centre={centre} y={y} highlight={lit} />
      ) : lit === undefined ? (
        <>
          {compareLine}
          <ChartLines series={series} centre={centre} y={y} />
        </>
      ) : (
        <>
          {compareLine}
          <ChartLines series={series} centre={centre} y={y} highlight={lit} only="quiet" />
          <ChartLines series={series} centre={centre} y={y} highlight={lit} only="highlighted" />
        </>
      )}
      {named ? (
        <ChartNames
          names={plotNames({
            kind,
            series,
            compare,
            lit,
            lone,
            nameX,
            y,
            bottom,
            value: shownValue,
          })}
        />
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

// The names as they will be written, with the highlighted series' last value in front of its name.
function withValues(names: string[], lit: number, value: string): string[] {
  return names.map((n, i) => (i === lit ? nameText({ name: n, value }) : n));
}

type NamesArgs = {
  kind: ChartPlotProps['kind'];
  series: ChartPlotProps['series'];
  compare: ChartPlotProps['compare'];
  lit: number | undefined;
  lone: boolean;
  nameX: number;
  y: (value: number) => number;
  bottom: number;
  value: string | undefined;
};

// Where each name goes: a line's name at its last point, a column's beside the last column at the middle of the
// bar or segment (a stacked column's in the order it is stacked, the highlighted series first), the comparison
// line's at its last point. Names are pushed apart so none touches the next, and kept between the top of the plot
// and the axis by their own edges, so a name of several lines never reaches the x labels.
function plotNames({
  kind,
  series,
  compare,
  lit,
  lone,
  nameX: x,
  y,
  bottom,
  value,
}: NamesArgs): PlotName[] {
  const last = series[0]!.values.length - 1;
  const wanted: Omit<PlotName, 'y'>[] = [];
  const ys: number[] = [];
  const blocks: number[] = [];
  const add = (at: number, name: Omit<PlotName, 'y'>) => {
    ys.push(at);
    blocks.push(nameBlock(nameText(name)));
    wanted.push(name);
  };
  if (lit !== undefined) {
    const stacked = new Map<number, number>();
    if (kind === 'stacked') {
      let base = 0;
      for (const j of stackOrder(series.length, lit)) {
        const v = series[j]!.values[last]!;
        stacked.set(j, y(base + v / 2));
        base += v;
      }
    }
    series.forEach((s, j) => {
      const v = s.values[last]!;
      const at = kind === 'line' ? y(v) : kind === 'stacked' ? stacked.get(j)! : y(v / 2);
      add(at, {
        x,
        name: s.name,
        tone: j === lit ? 'accent' : 'quiet',
        swatch: kind === 'line' ? undefined : quietFill(j, lit),
        value: j === lit ? value : undefined,
      });
    });
  }
  if (lone) {
    const v = series[0]!.values[last]!;
    add(kind === 'line' ? y(v) : y(v / 2), {
      x,
      name: series[0]!.name,
      tone: 'accent',
      swatch: kind === 'line' ? undefined : SERIES_COLORS[0],
    });
  }
  if (compare !== undefined)
    add(y(compare.values[last]!), { x, name: compare.name, tone: 'quiet' });
  // Every block is as tall as the tallest, so one gap serves for all; a name's middle then stays half a block from
  // either end.
  const tallest = Math.max(...blocks);
  const placed = spreadLabels(ys, tallest + 8, {
    min: TOP - 30 + tallest / 2,
    max: bottom - tallest / 2,
  });
  return wanted.map((w, i) => ({ ...w, y: placed[i]! }));
}
