import { useRef } from 'react';
import type { EChartsOption } from 'echarts';
import { EChart } from '../../drawings/EChart';
import {
  AXIS_TEXT,
  LABEL_TEXT,
  baseOption,
  categoryAxis,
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
  sumOf,
  textWidth,
  ticksOf,
  wrapText,
} from './changeShared';

type Series = { name: string; values: number[]; highlight?: boolean };
export type StackedData = { x: string[]; series: Series[]; unit?: string };

const TOP = 64;
const BOTTOM = 76;
const TOTAL_TEXT = 32;
const NAME_GAP = 18;

// The order the segments are stacked in, bottom first: the highlighted series sits on the baseline, the rest follow in
// the order they were given. With none highlighted the first is.
export function stackOrder(series: readonly { highlight?: boolean }[]): number[] {
  const lead = Math.max(
    0,
    series.findIndex((s) => s.highlight === true),
  );
  return [lead, ...series.map((_, i) => i).filter((i) => i !== lead)];
}

export const totalsOf = (series: readonly Series[], count: number): number[] =>
  Array.from({ length: count }, (_, i) => sumOf(series.map((s) => s.values[i]!)));

const wordsOf = ({ x, series, unit }: StackedData) => {
  const decimals = decimalsOf(series.flatMap((s) => s.values).concat(totalsOf(series, x.length)));
  const lead = series[stackOrder(series)[0]!]!;
  const totals = totalsOf(series, x.length);
  const last = x.length - 1;
  return [
    `${lead.name} is the part to read, on the baseline.`,
    `Total at ${x[0]}: ${formatValue(totals[0]!, decimals, unit)}. Total at ${x[last]}: ${formatValue(totals[last]!, decimals, unit)}.`,
    `At ${x[last]}: ${series.map((s) => `${s.name} ${formatValue(s.values[last]!, decimals, unit)}`).join(', ')}.`,
  ].join(' ');
};

export function stackedOption(
  t: DrawTokens,
  data: StackedData,
  width: number,
  height: number,
): EChartsOption {
  const { x, series, unit } = data;
  const order = stackOrder(series);
  const last = x.length - 1;
  const totals = totalsOf(series, x.length);
  const decimals = decimalsOf(series.flatMap((s) => s.values).concat(totals));
  const axis = niceAxis(totals, 5, true);
  const written = (v: number) => formatValue(v, stepDecimals(axis.step), unit, true);
  const body = t.fontBody;
  const axisWidth = Math.max(
    ...ticksOf(axis).map((v) => textWidth(written(v), body, AXIS_TEXT, 400)),
  );
  const nameWidth = Math.min(
    Math.round(width * 0.4),
    Math.max(...series.map((s) => textWidth(s.name, body, LABEL_TEXT, 700))),
  );
  // A name wider than that goes onto more lines, broken between whole letters.
  const wrapped = series.map((s) => wrapText(s.name, body, LABEL_TEXT, 700, nameWidth));
  const ROW = Math.max(40, rowFor(Math.max(...wrapped.map((w) => w.length)), LABEL_TEXT));
  const totalW = Math.max(
    ...[0, x.length - 1].map((i) =>
      textWidth(formatValue(totals[i]!, decimals, unit), body, TOTAL_TEXT, 700),
    ),
  );
  const left = axisWidth + 24 + 16;
  const plotHeight = height - TOP - BOTTOM;
  // Bars take most of their slot but never more than 66 px, and leave room for the names on the right.
  const barMax = 66;
  const rightFor = (bar: number) =>
    Math.min(Math.round(width * 0.5), nameWidth + Math.max(bar, totalW) / 2 + NAME_GAP + 24);
  let bar = barMax;
  let right = rightFor(bar);
  bar = Math.max(12, Math.min(barMax, Math.floor(((width - left - right) / x.length) * 0.62)));
  right = rightFor(bar);
  const plotWidth = width - left - right;
  const yOf = (v: number) => TOP + ((axis.max - v) / (axis.max - axis.min)) * plotHeight;
  const valueAt = (y: number) => axis.max - ((y - TOP) / plotHeight) * (axis.max - axis.min);
  const widest = Math.max(...x.map((label) => textWidth(label, body, AXIS_TEXT, 400)));
  const step = labelStep(x.length, plotWidth, widest);

  // Where each series sits in the last column, middle of its segment, kept apart and below the last total.
  let run = 0;
  const middles = new Map<number, number>();
  for (const i of order) {
    const v = series[i]!.values[last]!;
    middles.set(i, yOf(run + v / 2));
    run += v;
  }
  const names = series.map((_, i) => middles.get(i)!);
  // Below the last total, but never so low that the names cannot all sit above the baseline.
  const floor = TOP + plotHeight;
  const spread = spreadLabels(names, ROW, {
    min: Math.min(yOf(totals[last]!) + ROW / 2, floor - (series.length - 1) * ROW),
    max: floor,
  });
  // The names start clear of the last column and of its total, whichever is wider.
  const totalWidth = textWidth(formatValue(totals[last]!, decimals, unit), body, TOTAL_TEXT, 700);
  const nameStart = Math.max(bar, totalWidth) / 2 + NAME_GAP;

  const colourOf = (i: number) => {
    const place = order.indexOf(i);
    return place === 0 ? t.accent : quietColour(t, place - 1);
  };
  const topOf = order[order.length - 1]!;
  const bars = order.map((i) => ({
    name: series[i]!.name,
    type: 'bar' as const,
    stack: 'all',
    barWidth: bar,
    data: series[i]!.values,
    itemStyle: {
      color: colourOf(i),
      borderColor: t.card,
      borderWidth: 2,
      borderRadius: i === topOf ? ([10, 10, 0, 0] as number[]) : 0,
    },
  }));
  const totalLabel = (index: number) => ({
    value: [index, totals[index]!],
    label: {
      show: true,
      position: 'top' as const,
      distance: 10,
      formatter: formatValue(totals[index]!, decimals, unit),
      ...fontOf(t),
      fontSize: TOTAL_TEXT,
      fontWeight: 700,
      color: t.ink,
    },
  });
  return {
    ...baseOption(t),
    grid: { left, right, top: TOP, bottom: BOTTOM },
    xAxis: {
      ...categoryAxis(t, x),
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
      ...bars,
      {
        type: 'scatter',
        silent: true,
        clip: false,
        symbolSize: 0,
        z: 5,
        data: [totalLabel(0), ...(last > 0 ? [totalLabel(last)] : [])],
      },
      {
        type: 'scatter',
        silent: true,
        clip: false,
        symbolSize: 0,
        z: 5,
        data: series.map((_, i) => ({
          value: [last, valueAt(spread[i]!)],
          label: {
            show: true,
            position: 'right' as const,
            distance: nameStart,
            formatter: wrapped[i]!.join('\n'),
            ...fontOf(t),
            fontSize: LABEL_TEXT,
            lineHeight: Math.round(LABEL_TEXT * NAME_LINE),
            fontWeight: order.indexOf(i) === 0 ? 700 : 500,
            color: order.indexOf(i) === 0 ? t.accent : t.ink,
          },
        })),
      },
    ],
  };
}

function Draw({ data, width, height, tone }: DrawProps<StackedData>) {
  const ref = useRef<HTMLElement>(null);
  useDrawTokens(ref, tone);
  const words = wordsOf(data);
  return (
    <figure
      ref={ref}
      className="m-0"
      style={{ width, height, position: 'relative', fontFamily: 'var(--sw-font-body)' }}
    >
      <EChart
        key={JSON.stringify(data)}
        option={(t) => stackedOption(t, data, width, height)}
        width={width}
        height={height}
        tone={tone}
        label={words}
      />
      <figcaption style={VISUALLY_HIDDEN}>{words}</figcaption>
    </figure>
  );
}

export const kind: PictureKind<StackedData> = {
  name: 'stacked',
  check(data, c) {
    const rule = c.object({
      x: c.list(2, 12, c.text(12)),
      series: c.list(
        2,
        4,
        c.object({
          name: c.text(24),
          values: c.list(1, 12, c.number(0)),
          highlight: c.optional(c.bool),
        }),
      ),
      unit: c.optional(c.text(8)),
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
    if (read.series.filter((s) => s.highlight === true).length > 1)
      c.fail('data.series', 'at most one series can be highlighted');
    return c.ok() ? read : undefined;
  },
  Draw,
};
