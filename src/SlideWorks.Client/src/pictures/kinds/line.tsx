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
  labelStyle,
  lineStyle,
  spreadLabels,
  valueAxis,
} from '../../drawings/chartBase';
import { fontOf, useDrawTokens, type DrawTokens } from '../../drawings/tokens';
import type { DrawProps, PictureKind } from '../types';
import {
  NAME_LINE,
  VISUALLY_HIDDEN,
  decimalsOf,
  formatValue,
  labelStep,
  niceAxis,
  quietColour,
  rowFor,
  stepDecimals,
  textWidth,
  ticksOf,
  wrapText,
} from './changeShared';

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

const TOP = 64;
const BOTTOM = 76;
const NAME_GAP = 12;
const DOT_GAP = 26;

const inWords = ({ x, series, compare, unit, marker }: LineData) => {
  const decimals = decimalsOf([...series.flatMap((s) => s.values), ...(compare?.values ?? [])]);
  const last = x[x.length - 1]!;
  const lead = series[highlightOf(series)]!;
  const ends = series
    .map((s) => `${s.name} ${formatValue(s.values[s.values.length - 1]!, decimals, unit)}`)
    .join(', ');
  return [
    `${lead.name} is the line to read, from ${x[0]} to ${last}.`,
    `At ${last}: ${ends}${compare ? `, ${compare.name} ${formatValue(compare.values[compare.values.length - 1]!, decimals, unit)}` : ''}.`,
    marker ? `${marker.label} at ${marker.at}.` : undefined,
  ]
    .filter((part) => part !== undefined)
    .join(' ');
};

export function lineOption(
  t: DrawTokens,
  data: LineData,
  width: number,
  height: number,
): EChartsOption {
  const { x, series, compare, unit, marker } = data;
  const lead = highlightOf(series);
  const all = [...series.map((s) => s.values), ...(compare ? [compare.values] : [])];
  const flat = all.flat();
  const decimals = decimalsOf(flat);
  const axis = niceAxis(
    flat,
    4,
    flat.every((v) => v >= 0),
  );
  const decimalsOnAxis = stepDecimals(axis.step);
  const written = (v: number) => formatValue(v, decimalsOnAxis, unit, true);
  const body = t.fontBody;

  // The end labels: a value for the point, a name for every line, kept apart.
  const ends = [
    ...series.map((s, i) => ({
      name: s.name,
      value: s.values[s.values.length - 1]!,
      lead: i === lead,
      rank: i,
    })),
    ...(compare
      ? [
          {
            name: compare.name,
            value: compare.values[compare.values.length - 1]!,
            lead: false,
            rank: -1,
          },
        ]
      : []),
  ];
  const text = (e: (typeof ends)[number]) => (e.lead ? formatValue(e.value, decimals, unit) : '');
  const widthOf = (e: (typeof ends)[number]) =>
    (e.lead ? textWidth(text(e), body, VALUE_TEXT, 700) + NAME_GAP : 0) +
    textWidth(e.name, body, LABEL_TEXT, e.lead ? 700 : 600);
  // The labels take what they need up to 42% of the picture; a longer name goes onto more lines.
  const labelWidth = Math.min(Math.round(width * 0.42), Math.max(...ends.map(widthOf)));
  const nameRoom = (e: (typeof ends)[number]) =>
    labelWidth - (e.lead ? textWidth(text(e), body, VALUE_TEXT, 700) + NAME_GAP : 0);
  // A point's value sits beside its name when the name fits on one line; else the name goes on lines under the value.
  const wrapped = ends.map((e) => {
    const beside = wrapText(e.name, body, LABEL_TEXT, e.lead ? 700 : 600, nameRoom(e));
    return e.lead && beside.length > 1
      ? { lines: wrapText(e.name, body, LABEL_TEXT, 700, labelWidth), stacked: true }
      : { lines: beside, stacked: false };
  });
  const ROW = Math.max(
    48,
    ...wrapped.map((w) => rowFor(w.lines.length + (w.stacked ? 1.5 : 0), LABEL_TEXT)),
  );
  const axisWidth = Math.max(
    ...ticksOf(axis).map((v) => textWidth(written(v), body, AXIS_TEXT, 400)),
  );
  const left = axisWidth + 24 + 16;
  const right = Math.min(Math.round(width * 0.5), labelWidth + DOT_GAP + 24);
  const plotWidth = width - left - right;
  const plotHeight = height - TOP - BOTTOM;
  const yOf = (v: number) => TOP + ((axis.max - v) / (axis.max - axis.min)) * plotHeight;
  const valueAt = (y: number) => axis.max - ((y - TOP) / plotHeight) * (axis.max - axis.min);
  const spread = spreadLabels(
    ends.map((e) => yOf(e.value)),
    ROW,
    { min: TOP - 8, max: TOP + plotHeight + 8 },
  );
  const widest = Math.max(...x.map((label) => textWidth(label, body, AXIS_TEXT, 400)));
  const step = labelStep(x.length, plotWidth, widest);
  const last = x.length - 1;

  const rich = (colour: string, weight: number, ink: string) => ({
    v: {
      ...fontOf(t),
      fontSize: VALUE_TEXT,
      fontWeight: 700,
      lineHeight: Math.round(VALUE_TEXT * NAME_LINE),
      color: ink,
    },
    m: {
      ...fontOf(t),
      fontSize: LABEL_TEXT,
      fontWeight: weight,
      lineHeight: Math.round(LABEL_TEXT * NAME_LINE),
      color: colour,
    },
    n: {
      ...fontOf(t),
      fontSize: LABEL_TEXT,
      fontWeight: weight,
      lineHeight: Math.round(LABEL_TEXT * NAME_LINE),
      color: colour,
      padding: [0, 0, 0, NAME_GAP],
    },
  });
  const labels = {
    type: 'scatter' as const,
    symbolSize: 0,
    silent: true,
    clip: false,
    z: 6,
    data: ends.map((e, i) => ({
      value: [last, valueAt(spread[i]!)],
      label: {
        show: true,
        position: 'right' as const,
        distance: DOT_GAP,
        formatter: e.lead
          ? wrapped[i]!.stacked
            ? `{v|${text(e)}}\n{m|${wrapped[i]!.lines.join('\n')}}`
            : `{v|${text(e)}}{n|${wrapped[i]!.lines.join('\n')}}`
          : `{n|${wrapped[i]!.lines.join('\n')}}`,
        // The point is in the accent; the others, and the comparison, name themselves in full ink so a pale line never
        // carries the meaning alone.
        rich: rich(e.lead ? t.accent : t.ink, e.lead ? 700 : 600, t.accent),
      },
    })),
  };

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
      ...(isLead ? { areaStyle: areaStyle(t) } : {}),
    };
  });

  const marked = marker === undefined ? undefined : x.indexOf(marker.at);
  const rightHalf = marked !== undefined && marked >= x.length / 2;
  return {
    ...baseOption(t),
    grid: { left, right, top: TOP, bottom: BOTTOM },
    xAxis: {
      ...categoryAxis(t, x),
      boundaryGap: false,
      axisLabel: {
        ...categoryAxis(t, x).axisLabel,
        interval: (index: number) => (last - index) % step === 0,
      },
    },
    yAxis: {
      ...valueAxis(t),
      min: axis.min,
      max: axis.max,
      interval: axis.step,
      axisLabel: { ...valueAxis(t).axisLabel, formatter: (v: number) => written(v) },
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
      ...(marked === undefined || marked < 0
        ? []
        : [
            {
              type: 'scatter' as const,
              silent: true,
              z: 1,
              symbolSize: 0,
              data: [
                {
                  value: [marked, axis.max],
                  label: {
                    show: true,
                    position: 'top' as const,
                    align: rightHalf ? ('right' as const) : ('left' as const),
                    distance: 14,
                    formatter: marker!.label,
                    ...labelStyle(t, t.ink, LABEL_TEXT, 600),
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
  // Read so the figure's own tokens are in force on first paint; the chart reads its own from its element.
  useDrawTokens(ref, tone);
  const words = inWords(data);
  return (
    <figure
      ref={ref}
      className="m-0"
      style={{ width, height, position: 'relative', fontFamily: 'var(--sw-font-body)' }}
    >
      <EChart
        key={JSON.stringify(data)}
        option={(t) => lineOption(t, data, width, height)}
        width={width}
        height={height}
        tone={tone}
        label={words}
      />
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
    return c.ok() ? read : undefined;
  },
  Draw,
};
