import { useRef } from 'react';
import type { EChartsOption } from 'echarts';
import { EChart } from '../../drawings/EChart';
import {
  AXIS_TEXT,
  LABEL_TEXT,
  baseOption,
  categoryAxis,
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
  sumOf,
  textWidth,
  tickWords,
  ticksFor,
  valueWords,
  wrapText,
} from './changeShared';
import { PictureWait, usePictureFonts } from './pictureFonts';

type Series = { name: string; values: number[]; highlight?: boolean };
export type StackedData = { x: string[]; series: Series[]; unit?: string };

const TOP = 64;
const BOTTOM = 76;
const TOTAL_TEXT = 32;
const TOTAL_MIN = 20;
const NAME_GAP = 18;
const PAD = 12;
const NAME_LINE_PX = Math.round(LABEL_TEXT * NAME_LINE);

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

// The data in words, as the chart layout says its own: every series with every x label and value, then the totals.
export const wordsOf = ({ x, series, unit }: StackedData): string =>
  chartDescription({
    kind: 'stacked',
    xLabels: x,
    series,
    yUnit: unit,
    highlight: stackOrder(series)[0]! + 1,
  });

const textsOf = ({ x, series }: StackedData): string[] => [
  ...x,
  ...series.map((s) => s.name),
  '0123456789.,+−%KMB',
];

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
  const ticks = ticksFor(totals, 5, true);
  const axisText = tickWords(ticks);
  const body = t.fontBody;
  const axisWidth = Math.max(...axisText.map((v) => textWidth(v, body, AXIS_TEXT, 400)));
  const nameWidth = Math.min(
    Math.round(width * 0.4),
    Math.max(...series.map((s) => textWidth(s.name, body, LABEL_TEXT, 700))),
  );
  // A name wider than that goes onto more lines, broken between whole letters.
  const wrapped = series.map((s) => wrapText(s.name, body, LABEL_TEXT, 700, nameWidth));
  const ends = [0, last].filter((i, k, all) => all.indexOf(i) === k);
  const totalText = (i: number) => valueWords(totals[i]!, ticks, unit);

  // The columns take most of their slot but never more than 66 px. A total never reaches over another column: it is set
  // at 32 px, smaller down to 20 px when it is wider than its column's room, and then shifted away from its neighbour.
  const plan = (leftMargin: number) => {
    let bar = 66;
    let size = TOTAL_TEXT;
    let right = 0;
    for (let round = 0; round < 3; round++) {
      const nameStart = (b: number, w: number) => Math.max(b, w) / 2 + NAME_GAP;
      right = Math.min(
        Math.round(width * 0.5),
        nameWidth + nameStart(bar, textWidth(totalText(last), body, size, 700)) + 24,
      );
      bar = Math.max(
        12,
        Math.min(66, Math.floor(((width - leftMargin - right) / x.length) * 0.62)),
      );
    }
    const slot = (width - leftMargin - right) / x.length;
    const half = slot - bar / 2 - 4;
    const widthAt = (px: number) =>
      Math.max(...ends.map((i) => textWidth(totalText(i), body, px, 700)));
    while (size > TOTAL_MIN && widthAt(size) / 2 > half) size--;
    const wide = (i: number) => textWidth(totalText(i), body, size, 700) + PAD;
    const shift = (i: number) => Math.max(0, Math.ceil(wide(i) / 2 - half));
    return { bar, size, slot, wide, shift, right };
  };
  const base = axisWidth + 24 + 16;
  // The first total, shifted away from its neighbour, may reach past the plot's left edge: the axis words move left by as
  // much, so it never lies over one.
  const reach = (p: ReturnType<typeof plan>) =>
    Math.max(0, Math.ceil(p.wide(0) / 2 + p.shift(0) - p.slot / 2));
  let extra = 0;
  for (let round = 0; round < 3; round++) extra = reach(plan(base + extra));
  const left = base + extra;
  const { bar, size, wide, shift } = plan(left);
  const nameStart = Math.max(bar / 2, wide(last) / 2 + shift(last)) + NAME_GAP;
  const right = Math.min(Math.round(width * 0.5), nameWidth + nameStart + 24);
  const plotWidth = width - left - right;
  const plotHeight = height - TOP - BOTTOM;
  const yOf = (v: number) => TOP + ((ticks.hi - v) / (ticks.hi - ticks.lo)) * plotHeight;
  const valueAt = (y: number) => ticks.hi - ((y - TOP) / plotHeight) * (ticks.hi - ticks.lo);
  const widest = Math.max(...x.map((label) => textWidth(label, body, AXIS_TEXT, 400)));
  const shown = shownLabels(x.length, plotWidth, widest);

  // Where each series sits in the last column, middle of its segment, kept apart; the last line of the lowest name stays
  // above the baseline.
  let run = 0;
  const middles = new Map<number, number>();
  for (const i of order) {
    const v = series[i]!.values[last]!;
    middles.set(i, yOf(run + v / 2));
    run += v;
  }
  const spread = spreadHeights(
    series.map((_, i) => middles.get(i)!),
    wrapped.map((w) => w.length * NAME_LINE_PX),
    6,
    { top: TOP - 8, bottom: TOP + plotHeight },
  );

  const colourOf = (i: number) => {
    const place = order.indexOf(i);
    return place === 0 ? t.accent : quietColour(t, place - 1);
  };
  // The top of each column is rounded, whichever series is the last above zero in it.
  const topIn = (column: number) =>
    [...order].reverse().find((i) => series[i]!.values[column]! > 0);
  const bars = order.map((i) => ({
    name: series[i]!.name,
    type: 'bar' as const,
    stack: 'all',
    barWidth: bar,
    data: series[i]!.values.map((value, column) => ({
      value,
      itemStyle: { borderRadius: topIn(column) === i ? [10, 10, 0, 0] : 0 },
    })),
    itemStyle: { color: colourOf(i), borderColor: t.card, borderWidth: 2 },
  }));
  // Text over the grid sits on the card's own colour, so a grid line never runs through it.
  const onCard = { backgroundColor: t.card, padding: [2, 6, 2, 6] as number[] };
  const totalLabel = (index: number) => ({
    name: totalText(index),
    value: [index, totals[index]!],
    label: {
      show: true,
      position: 'top' as const,
      distance: 10,
      offset: [index === 0 && last > 0 ? -shift(index) : shift(index), 0],
      formatter: () => totalText(index),
      ...fontOf(t),
      fontSize: size,
      fontWeight: 700,
      color: t.ink,
      ...onCard,
    },
  });
  return {
    ...baseOption(t),
    grid: { left, right, top: TOP, bottom: BOTTOM },
    xAxis: {
      ...categoryAxis(t, x),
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
        margin: 24 + extra,
        formatter: (_: number, index: number) => axisText[index]!,
      },
    },
    series: [
      ...bars,
      {
        type: 'scatter',
        silent: true,
        clip: false,
        symbolSize: 0,
        z: 5,
        itemStyle: { opacity: 1 },
        data: [totalLabel(0), ...(last > 0 ? [totalLabel(last)] : [])],
      },
      {
        type: 'scatter',
        silent: true,
        clip: false,
        symbolSize: 0,
        z: 5,
        itemStyle: { opacity: 1 },
        data: series.map((s, i) => ({
          name: s.name,
          value: [last, valueAt(spread[i]!)],
          label: {
            show: true,
            position: 'right' as const,
            distance: nameStart,
            formatter: () => wrapped[i]!.join('\n'),
            ...fontOf(t),
            fontSize: LABEL_TEXT,
            lineHeight: NAME_LINE_PX,
            fontWeight: order.indexOf(i) === 0 ? 700 : 500,
            color: order.indexOf(i) === 0 ? t.accent : t.ink,
            ...onCard,
          },
        })),
      },
    ],
  };
}

function Draw({ data, width, height, tone }: DrawProps<StackedData>) {
  const ref = useRef<HTMLElement>(null);
  const tokens = useDrawTokens(ref, tone);
  const words = wordsOf(data);
  const fonts = usePictureFonts(tokens, textsOf(data), [400, 500, 700]);
  return (
    <figure
      ref={ref}
      className="m-0"
      style={{ width, height, position: 'relative', fontFamily: 'var(--sw-font-body)' }}
    >
      {fonts.state === 'ready' ? (
        <EChart
          key={JSON.stringify(data)}
          option={(t) => stackedOption(t, data, width, height)}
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
