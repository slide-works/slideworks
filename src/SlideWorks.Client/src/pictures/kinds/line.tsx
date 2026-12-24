import { useRef } from 'react';
import type { EChartsOption } from 'echarts';
import { EChart } from '../../drawings/EChart';
import {
  AXIS_TEXT,
  LABEL_TEXT,
  VALUE_TEXT,
  areaStyle,
  baseOption,
  categoryAxis,
  endDot,
  lineStyle,
  valueAxis,
} from '../../drawings/chartBase';
import { fontOf, useDrawTokens, type DrawTokens } from '../../drawings/tokens';
import { chartDescription } from '../../slides/charts/describeChart';
import type { DrawProps, PictureKind } from '../types';
import {
  NAME_LINE,
  VISUALLY_HIDDEN,
  quietColour,
  shownLabels,
  spreadHeights,
  textWidth,
  tickWords,
  ticksFor,
  valueWords,
  wrapText,
} from './changeShared';
import { PictureWait, usePictureFonts } from './pictureFonts';

type Series = { name: string; values: number[]; highlight?: boolean };
export type LineData = {
  x: string[];
  series: Series[];
  compare?: { name: string; values: number[] };
  unit?: string;
  marker?: { at: string; label: string };
};

// The series that is the point: the marked one, else the first.
export const highlightOf = (series: readonly { highlight?: boolean }[]): number =>
  Math.max(
    0,
    series.findIndex((s) => s.highlight === true),
  );

const BOTTOM = 76;
const NAME_GAP = 12;
const DOT_GAP = 26;
const END_AIR = 8;
const VALUE_LINE = Math.round(VALUE_TEXT * NAME_LINE);
const NAME_LINE_PX = Math.round(LABEL_TEXT * NAME_LINE);

// The data in words, as the chart layout says its own: every series with every x label and value, the comparison and the marker.
export const inWords = ({ x, series, compare, unit, marker }: LineData): string =>
  chartDescription({
    kind: 'line',
    xLabels: x,
    series,
    yUnit: unit,
    highlight: highlightOf(series) + 1,
    compare,
    marker: marker === undefined ? undefined : { x: x.indexOf(marker.at) + 1, label: marker.label },
  });

// Every text the picture may draw, for the fonts.
const textsOf = ({ x, series, compare, marker }: LineData): string[] => [
  ...x,
  ...series.map((s) => s.name),
  ...(compare ? [compare.name] : []),
  ...(marker ? [marker.label] : []),
  '0123456789.,+−%KMB',
];

type End = { name: string; value: number; lead: boolean };

export function lineOption(
  t: DrawTokens,
  data: LineData,
  width: number,
  height: number,
  // The names take up to half the picture, not 42%: set when the names did not fit stacked at 42%.
  wide = false,
): EChartsOption {
  const { x, series, compare, unit, marker } = data;
  const lead = highlightOf(series);
  const flat = [...series.flatMap((s) => s.values), ...(compare?.values ?? [])];
  const ticks = ticksFor(
    flat,
    4,
    flat.every((v) => v >= 0),
  );
  const axisText = tickWords(ticks);
  const body = t.fontBody;

  // The end labels: a value for the point, a name for every line, kept apart.
  const ends: End[] = [
    ...series.map((s, i) => ({ name: s.name, value: s.values.at(-1)!, lead: i === lead })),
    ...(compare ? [{ name: compare.name, value: compare.values.at(-1)!, lead: false }] : []),
  ];
  const valueText = (e: End) => (e.lead ? valueWords(e.value, ticks, unit) : '');
  const valueWidth = (e: End) => textWidth(valueText(e), body, VALUE_TEXT, 700);
  const widthOf = (e: End) =>
    (e.lead ? valueWidth(e) + NAME_GAP : 0) +
    textWidth(e.name, body, LABEL_TEXT, e.lead ? 700 : 600);
  // The labels take what they need up to 42% of the picture (up to what half of it leaves, when they did not fit at 42%); a
  // longer name goes onto more lines.
  const labelWidth = Math.min(
    wide ? Math.floor(width * 0.5) - DOT_GAP - 24 : Math.round(width * 0.42),
    Math.max(...ends.map(widthOf)),
  );
  const layouts = ends.map((e) => {
    const weight = e.lead ? 700 : 600;
    const beside = wrapText(
      e.name,
      body,
      LABEL_TEXT,
      weight,
      labelWidth - (e.lead ? valueWidth(e) + NAME_GAP : 0),
    );
    // A value sits beside its name when the name fits on one line; else the name goes on lines under the value.
    const under = e.lead && beside.length > 1;
    const lines = under ? wrapText(e.name, body, LABEL_TEXT, weight, labelWidth) : beside;
    const nameH = lines.length * NAME_LINE_PX;
    return {
      lines,
      under,
      nameH,
      height: under ? VALUE_LINE + nameH : Math.max(nameH, e.lead ? VALUE_LINE : 0),
    };
  });

  const axisWidth = Math.max(...axisText.map((v) => textWidth(v, body, AXIS_TEXT, 400)));
  const widest = Math.max(...x.map((label) => textWidth(label, body, AXIS_TEXT, 400)));
  // The first x label is centred on the plot's left edge, so the margin holds half of it.
  const left = Math.max(
    axisWidth + 24 + 16,
    Math.ceil(textWidth(x[0]!, body, AXIS_TEXT, 400) / 2) + 8,
  );
  const right = Math.min(Math.round(width * 0.5), labelWidth + DOT_GAP + 24);
  const plotWidth = width - left - right;
  const last = x.length - 1;

  // The marker's note goes over the plot on the side of its line where it fits, else wrapped on the roomier side.
  const marked = marker === undefined ? undefined : x.indexOf(marker.at);
  let note: { lines: string[]; align: 'left' | 'right' } | undefined;
  if (marker !== undefined && marked !== undefined) {
    const at = (marked / last) * plotWidth;
    const room = { left: at, right: plotWidth - at };
    const w = textWidth(marker.label, body, LABEL_TEXT, 600);
    const preferred = marked >= x.length / 2 ? 'right' : 'left';
    const fitting = [preferred, preferred === 'right' ? 'left' : 'right'].find(
      (side) => w <= (side === 'right' ? room.left : room.right),
    ) as 'left' | 'right' | undefined;
    const align = fitting ?? (room.left >= room.right ? 'right' : 'left');
    const space = Math.max(40, Math.floor(align === 'right' ? room.left : room.right));
    note = {
      align,
      lines: fitting ? [marker.label] : wrapText(marker.label, body, LABEL_TEXT, 600, space),
    };
  }
  const TOP = note === undefined ? 64 : Math.max(64, note.lines.length * NAME_LINE_PX + 14 + 12);
  const plotHeight = height - TOP - BOTTOM;
  const yOf = (v: number) => TOP + ((ticks.hi - v) / (ticks.hi - ticks.lo)) * plotHeight;
  const valueAt = (y: number) => ticks.hi - ((y - TOP) / plotHeight) * (ticks.hi - ticks.lo);
  // The names stacked, each with its gap, must fit between the top of the plot and its baseline: else the lowest would run down
  // over the x labels. Wider first; when that is not enough, the picture is refused, with what to change.
  const stacked = layouts.reduce((sum, l) => sum + l.height, 0) + END_AIR * (ends.length - 1);
  if (stacked > plotHeight + 8) {
    if (!wide) return lineOption(t, data, width, height, true);
    throw new Error(
      `the ${ends.length} names at the line ends do not fit this picture's height (they need ${Math.ceil(stacked)} px, it has ${Math.floor(plotHeight + 8)} px). Use shorter series names (a name that is too wide takes two lines), fewer series or a larger slot`,
    );
  }
  // Each label keeps its own height apart; the last line of the lowest stays on the baseline.
  const spread = spreadHeights(
    ends.map((e) => yOf(e.value)),
    layouts.map((l) => l.height),
    END_AIR,
    { top: TOP - 8, bottom: TOP + plotHeight },
  );
  const shown = shownLabels(x.length, plotWidth, widest);

  const label = (
    text: string,
    colour: string,
    size: number,
    weight: number,
    distance: number,
    lineHeight: number,
  ) => ({
    show: true,
    position: 'right' as const,
    distance,
    // A function, not a string, so braces in a name are only letters.
    formatter: () => text,
    ...fontOf(t),
    fontSize: size,
    fontWeight: weight,
    lineHeight,
    color: colour,
  });
  const points = ends.flatMap((e, i) => {
    const l = layouts[i]!;
    const y = spread[i]!;
    const top = y - l.height / 2;
    const colour = e.lead ? t.accent : t.ink;
    const weight = e.lead ? 700 : 600;
    const name = (at: number, distance: number) => ({
      name: e.name,
      value: [last, valueAt(at)],
      label: label(l.lines.join('\n'), colour, LABEL_TEXT, weight, distance, NAME_LINE_PX),
    });
    if (!e.lead) return [name(y, DOT_GAP)];
    const text = valueText(e);
    const value = (at: number) => ({
      name: text,
      value: [last, valueAt(at)],
      label: label(text, t.accent, VALUE_TEXT, 700, DOT_GAP, VALUE_LINE),
    });
    return l.under
      ? [value(top + VALUE_LINE / 2), name(top + VALUE_LINE + l.nameH / 2, DOT_GAP)]
      : [value(y), name(y, DOT_GAP + valueWidth(e) + NAME_GAP)];
  });
  const labels = {
    type: 'scatter' as const,
    symbolSize: 0,
    silent: true,
    clip: false,
    z: 6,
    // The scatter default is a fifth see-through, and its labels would be too.
    itemStyle: { opacity: 1 },
    data: points,
  };

  // The area runs from the highlighted line to the zero line, and its gradient is relative to the box of that area: the line's own
  // highest and lowest value, with zero between them or at an end. So where zero sits in that box comes from the line, not the axis.
  const crossing = ticks.lo < 0 && ticks.hi >= 0;
  const leadValues = series[lead]!.values;
  const areaHigh = Math.max(0, ...leadValues);
  const areaLow = Math.min(0, ...leadValues);
  const zeroInArea = areaHigh === areaLow ? 1 : areaHigh / (areaHigh - areaLow);

  const lines = series.map((s, i) => {
    const isLead = i === lead;
    const rank = i < lead ? i : i - 1;
    return {
      type: 'line' as const,
      data: s.values,
      z: isLead ? 4 : 2,
      symbol: isLead ? ('circle' as const) : ('none' as const),
      symbolSize: (_: number, p: { dataIndex: number }) => (p.dataIndex === last ? 26 : 0),
      lineStyle: isLead
        ? lineStyle(t, 'main')
        : { ...lineStyle(t, 'quiet'), color: quietColour(t, rank) },
      itemStyle: endDot(t, t.card),
      // Fades from the line to the zero line when the axis crosses zero, so a line that goes below zero fills to it from both
      // sides; else to the axis's low end.
      ...(isLead
        ? {
            areaStyle: {
              ...areaStyle(t, crossing ? zeroInArea : undefined),
              origin: crossing ? (0 as const) : ('start' as const),
            },
          }
        : {}),
    };
  });

  return {
    ...baseOption(t),
    grid: { left, right, top: TOP, bottom: BOTTOM },
    xAxis: {
      ...categoryAxis(t, x),
      boundaryGap: false,
      axisLabel: {
        ...categoryAxis(t, x).axisLabel,
        interval: (index: number) => shown.has(index),
      },
    },
    yAxis: {
      ...valueAxis(t),
      min: ticks.lo,
      max: ticks.hi,
      interval: ticks.step,
      axisLabel: {
        ...valueAxis(t).axisLabel,
        formatter: (_: number, index: number) => axisText[index]!,
      },
    },
    series: [
      ...(compare
        ? [
            {
              type: 'line' as const,
              data: compare.values,
              z: 3,
              symbol: 'none' as const,
              lineStyle: lineStyle(t, 'compare'),
            },
          ]
        : []),
      ...lines,
      labels,
      ...(note === undefined || marked === undefined
        ? []
        : [
            {
              type: 'scatter' as const,
              silent: true,
              z: 1,
              symbolSize: 0,
              itemStyle: { opacity: 1 },
              data: [
                {
                  name: marker!.label,
                  value: [marked, ticks.hi],
                  label: {
                    show: true,
                    position: 'top' as const,
                    align: note.align,
                    distance: 14,
                    formatter: () => note.lines.join('\n'),
                    ...fontOf(t),
                    fontSize: LABEL_TEXT,
                    fontWeight: 600,
                    lineHeight: NAME_LINE_PX,
                    color: t.ink,
                  },
                },
              ],
              markLine: {
                silent: true,
                symbol: 'none',
                label: { show: false },
                lineStyle: { color: t.muted, width: 1.5, type: [6, 8] as number[] },
                data: [{ xAxis: marked }],
              },
            },
          ]),
    ],
  };
}

function Draw({ data, width, height, tone }: DrawProps<LineData>) {
  const ref = useRef<HTMLElement>(null);
  const tokens = useDrawTokens(ref, tone);
  const words = inWords(data);
  const fonts = usePictureFonts(tokens, textsOf(data), [400, 600, 700]);
  return (
    <figure
      ref={ref}
      className="m-0"
      style={{ width, height, position: 'relative', fontFamily: 'var(--sw-font-body)' }}
    >
      {fonts.state === 'ready' ? (
        <EChart
          key={JSON.stringify(data)}
          option={(t) => lineOption(t, data, width, height)}
          width={width}
          height={height}
          tone={tone}
          label={words}
        />
      ) : (
        <PictureWait state={fonts} width={width} height={height} />
      )}
      <figcaption style={VISUALLY_HIDDEN}>{words}</figcaption>
    </figure>
  );
}

export const kind: PictureKind<LineData> = {
  name: 'line',
  check(data, c) {
    const values = c.list(1, 24, c.number());
    const rule = c.object({
      x: c.list(2, 24, c.text(12)),
      series: c.list(
        1,
        4,
        c.object({
          name: c.text(24),
          values: c.list(1, 24, c.number()),
          highlight: c.optional(c.bool),
        }),
      ),
      compare: c.optional(c.object({ name: c.text(24), values })),
      unit: c.optional(c.text(8)),
      marker: c.optional(c.object({ at: c.text(12), label: c.text(24) })),
    });
    const read = c.run(rule, data);
    if (read === undefined) return undefined;
    read.series.forEach((s, i) => {
      if (s.values.length !== read.x.length)
        c.fail(
          `data.series[${i}].values`,
          `${s.values.length} values, but there are ${read.x.length} x labels`,
        );
    });
    if (read.compare && read.compare.values.length !== read.x.length)
      c.fail(
        'data.compare.values',
        `${read.compare.values.length} values, but there are ${read.x.length} x labels`,
      );
    if (read.series.filter((s) => s.highlight === true).length > 1)
      c.fail('data.series', 'at most one series can be highlighted');
    if (read.marker && !read.x.includes(read.marker.at))
      c.fail('data.marker.at', 'must be one of the x labels');
    else if (read.marker && read.x.filter((label) => label === read.marker!.at).length > 1)
      c.fail('data.marker.at', 'is more than one of the x labels, so the marker has no one place');
    return c.ok() ? read : undefined;
  },
  Draw,
};
