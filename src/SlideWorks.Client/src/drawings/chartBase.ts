import type { EChartsOption } from 'echarts';
import { fontOf, type DrawTokens } from './tokens';

// The base every ECharts chart is drawn on (SW-1630 C4): the axis, grid, line and bar styles of the house look, so a
// chart recipe is only its data and its form. No legend, no tooltip, no animation, and one gradient only (areaStyle): a name sits on the
// line it names, and a picture has nothing to hover. Text is never under MIN_TEXT px.

export const MIN_TEXT = 22;
export const AXIS_TEXT = 26;
export const LABEL_TEXT = 28;
export const VALUE_TEXT = 40;

// How much of the accent shows at the line, at the top of the area.
const AREA_TOP = 0.3;

// What every option starts from.
export function baseOption(t: DrawTokens): Pick<EChartsOption, 'animation' | 'textStyle'> {
  return { animation: false, textStyle: { ...fontOf(t), fontSize: AXIS_TEXT } };
}

// A text style for a label: its size is raised to MIN_TEXT, never lower.
export function labelStyle(t: DrawTokens, colour: string, size = LABEL_TEXT, weight = 500) {
  return { ...fontOf(t), fontSize: Math.max(size, MIN_TEXT), fontWeight: weight, color: colour };
}

// A category axis: labels in muted ink, no ticks, and a quiet baseline.
export function categoryAxis(t: DrawTokens, data: readonly string[], baseline = true) {
  return {
    type: 'category' as const,
    data: [...data],
    axisTick: { show: false },
    axisLine: baseline ? { lineStyle: { color: t.grid, width: 2 } } : { show: false },
    axisLabel: { ...labelStyle(t, t.muted, AXIS_TEXT, 400), margin: 22 },
  };
}

// A value axis: grid lines in the grid colour, labels in muted ink, optionally formatted ("{value}%").
export function valueAxis(t: DrawTokens, formatter?: string) {
  return {
    type: 'value' as const,
    axisLabel: { ...labelStyle(t, t.muted, AXIS_TEXT, 400), margin: 24, formatter },
    axisLine: { show: false },
    axisTick: { show: false },
    splitLine: { lineStyle: { color: t.grid, width: 1.5 } },
  };
}

// A value axis that is not drawn, for bars that carry their own value labels.
export const hiddenValueAxis = { type: 'value' as const, show: false };

export type LineRole = 'main' | 'quiet' | 'compare';

// The three lines of a chart: the one that is the point, the others that go quiet, and a dashed line to compare to.
export function lineStyle(t: DrawTokens, role: LineRole) {
  switch (role) {
    case 'main':
      return { color: t.accent, width: 7, cap: 'round' as const, join: 'round' as const };
    case 'quiet':
      return { color: t.accentPast, width: 5, cap: 'round' as const, join: 'round' as const };
    case 'compare':
      return { color: t.muted, width: 4, type: [1, 11], cap: 'round' as const };
  }
}

// The soft area under the one highlighted line (D13): it fades from the accent at the line to nothing at the baseline.
// This is the only gradient the base draws. A gradient is relative to the box of the drawn area, so when the area runs to a zero
// line that is not at the bottom of its box, `zero` is where it is, from 0 (the top of the box) to 1 (the bottom): the fade is then
// nothing at the zero line and stronger towards the line on both sides. Left out, or 1, the zero line is the bottom.
export function areaStyle(t: DrawTokens, zero?: number) {
  // An accent with its alpha as two hex digits on the end.
  const alpha = (share: number) =>
    `${t.accent}${Math.round(share * 255)
      .toString(16)
      .padStart(2, '0')}`;
  const at = zero === undefined ? 1 : Math.min(1, Math.max(0, zero));
  const colorStops =
    at >= 1
      ? [
          { offset: 0, color: alpha(AREA_TOP) },
          { offset: 1, color: alpha(0) },
        ]
      : at <= 0
        ? [
            { offset: 0, color: alpha(0) },
            { offset: 1, color: alpha(AREA_TOP) },
          ]
        : [
            { offset: 0, color: alpha(AREA_TOP) },
            { offset: at, color: alpha(0) },
            { offset: 1, color: alpha(AREA_TOP) },
          ];
  return {
    color: { type: 'linear' as const, x: 0, y: 0, x2: 0, y2: 1, colorStops },
  };
}

export type BarRole = 'main' | 'quiet';

// A bar: the accent for the point, the past tint for the rest, rounded at the end it grows to.
export function barStyle(t: DrawTokens, role: BarRole, radius: [number, number, number, number]) {
  return { color: role === 'main' ? t.accent : t.accentPast, borderRadius: radius };
}

// The dot at the end of a line, ringed in the colour of the ground the chart sits on so it sits clear of the line:
// the paper by default, `t.card` on a card.
export function endDot(t: DrawTokens, ground = t.paper) {
  return { color: t.accent, borderColor: ground, borderWidth: 5 };
}

// Moves end-of-line labels apart. `ys` are the labels' wanted positions in any order; the result has the same order
// and each label as close to its wanted position as possible with at least `minGap` between neighbours. Labels that
// are equal keep their order in `ys`. A group that is pushed apart stays centred on where its labels wanted to be.
// With `bounds` every label stays between bounds.min and bounds.max while there is room for them all. When there is
// not, the gap wins: the labels start at bounds.min, keep their order and `minGap`, and the last runs past bounds.max
// (the caller can see that by comparing). Nothing is squeezed closer than `minGap`.
export function spreadLabels(
  ys: readonly number[],
  minGap: number,
  bounds?: { min: number; max: number },
): number[] {
  const order = ys.map((_, i) => i).sort((a, b) => ys[a]! - ys[b]! || a - b);
  type Block = { first: number; count: number; start: number };
  const blocks: Block[] = [];
  const startOf = (first: number, count: number): number => {
    let sum = 0;
    for (let k = 0; k < count; k++) sum += ys[order[first + k]!]! - k * minGap;
    return sum / count;
  };
  order.forEach((_, position) => {
    blocks.push({ first: position, count: 1, start: ys[order[position]!]! });
    for (;;) {
      const last = blocks[blocks.length - 1]!;
      const before = blocks[blocks.length - 2];
      if (before === undefined || before.start + before.count * minGap <= last.start + 1e-9) break;
      blocks.splice(blocks.length - 2, 2, {
        first: before.first,
        count: before.count + last.count,
        start: startOf(before.first, before.count + last.count),
      });
    }
  });
  const result = new Array<number>(ys.length);
  // Each block's start, less the gaps above it, is non-decreasing; clamping that keeps the order and the gaps and
  // is the nearest answer to the wanted positions that stays inside the bounds.
  const low = bounds?.min ?? -Infinity;
  const high = Math.max(low, (bounds?.max ?? Infinity) - (ys.length - 1) * minGap);
  for (const block of blocks) {
    const lift = block.first * minGap;
    const start = Math.min(Math.max(block.start - lift, low), high) + lift;
    for (let k = 0; k < block.count; k++) result[order[block.first + k]!] = start + k * minGap;
  }
  return result;
}
