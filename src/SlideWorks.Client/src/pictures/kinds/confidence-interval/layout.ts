import type { ConfidenceIntervalData } from '../confidence-interval';
import { textWidth, tickWords, ticksFor } from '../changeShared';
import { placeCountedRows, type CountedRowsLayout } from '../countedRows';
import { wrapWords } from '../wordWrap';
import { NO_CHANGE, directions, topLine, writtenRows } from './words';

// Where everything of a confidence interval picture goes, in slide pixels. Pure: the same data, slot and font always give
// the same picture, or undefined when it doesn't fit.

export const PAD = 24;
export const RANGE_SIZE = 22;
export const RANGE_WEIGHT = 500;
export const HEADING_SIZE = 26;
export const TICK_SIZE = 26;
export const DIRECTION_SIZE = 24;
const TOP = 112; // above the first row: the top line and "No change"
const BOTTOM = 98; // under the last row: the ticks and the two directions
const MOST_ROW = 104;
const LEAST_ROW = 46;
const LEAST_PLOT = 240;
const PLOT_SHARE = 0.36; // the plot keeps this much of the width before the names and results take more
const BESIDE_GAP = 20; // between an effect and its result on one line
const EDGE = 10; // the air a text over the plot keeps from the columns beside it
const RANGE_AIR = 12; // between a range's words and the line at 0
const SCALE_ROOM = 0.15; // of the longer side, shown on the other side of 0
const SHORTEST_SCALE = 1e-9;

export type ResultType = {
  stacked: boolean; // the result is under the effect, not beside it
  effectSize: number;
  resultSize: number;
  leastRow: number;
};

// The effect over its result, as the browser boxes the two lines (whole pixels above and below each baseline), with a
// pixel between them: the height of the block, and each baseline below its top.
export function stackOf(effectSize: number, resultSize: number) {
  const above = (size: number) => Math.round(size * 0.969);
  const box = (size: number) => above(size) + Math.round(size * 0.242);
  return {
    height: box(effectSize) + 1 + box(resultSize),
    effect: above(effectSize),
    result: box(effectSize) + 1 + above(resultSize),
  };
}
const stacked = (effectSize: number, resultSize: number): ResultType => ({
  stacked: true,
  effectSize,
  resultSize,
  leastRow: stackOf(effectSize, resultSize).height,
});
const beside = (effectSize: number, resultSize: number): ResultType => ({
  stacked: false,
  effectSize,
  resultSize,
  leastRow: LEAST_ROW,
});

// Largest first. Under the effect where the row is tall enough for both, otherwise beside it; the small stacked pair is
// for a narrow slot, where one line of both would leave the names no room.
const RESULT_TYPES: readonly ResultType[] = [
  stacked(36, 24),
  stacked(32, 24),
  beside(30, 24),
  beside(26, 22),
  stacked(22, 20),
  beside(22, 20),
];

export type IntervalLayout = {
  header: { lines: string[]; size: number; ys: number[] };
  names: CountedRowsLayout;
  type: ResultType;
  rows: ReturnType<typeof writtenRows>;
  centres: number[];
  rowHeight: number;
  top: number;
  bottom: number;
  left: number; // the plot's ends
  right: number;
  x: (value: number) => number;
  zero: number;
  noChangeX: number;
  ticks: { x: number; label: string | undefined }[];
  rangeX: number[]; // the middle of each row's range words
  effectX: number; // where each effect ends
  resultX: number; // where each result starts (beside) or ends (stacked)
};

// The ends of the scale: 0 is always inside, with room on its other side.
export function scaleEnds(rows: readonly { low: number; high: number }[]): [number, number] {
  const low = Math.min(0, ...rows.map((r) => r.low));
  const high = Math.max(0, ...rows.map((r) => r.high));
  return [Math.min(low, -SCALE_ROOM * high), Math.max(high, -SCALE_ROOM * low)];
}

// The middle of a range's words: over the middle of its bar, or else clear of the line at 0 and inside the bounds. The
// words of a bar that is on one side of 0 never go to the other side; those of a bar that crosses it go where there is
// room. Undefined when no place holds them.
export function rangeMiddle(
  { low, high }: { low: number; high: number },
  { mid, zero, half, from, to }: Record<'mid' | 'zero' | 'half' | 'from' | 'to', number>,
): number | undefined {
  const clear = half + RANGE_AIR;
  const [rightOf, leftOf] = [zero + clear, zero - clear];
  const sides =
    low >= 0
      ? [rightOf]
      : high <= 0
        ? [leftOf]
        : mid >= zero
          ? [rightOf, leftOf]
          : [leftOf, rightOf];
  return [mid, ...sides]
    .map((at) => Math.min(Math.max(at, from + half), to - half))
    .find(
      (at) =>
        at - half >= from - 0.5 &&
        Math.abs(at - zero) >= clear - 0.5 &&
        (low < 0 || at > zero) &&
        (high > 0 || at < zero),
    );
}

// The least air between the plot and the column on each side at which the range words fit between the line at 0 and that
// column, for a plot of at least `plot` pixels. Two answers, the narrower first. The first keeps room for the bars on one
// side of 0, whose words must be on that side; a bar that crosses 0 often finds a place in what the plot has to spare.
// The second keeps room for those too, on whichever side takes the least air.
function gapsFor(
  rows: ConfidenceIntervalData['rows'],
  halves: readonly number[],
  { zeroShare, plot, least }: { zeroShare: number; plot: number; least: [number, number] },
): [number, number][] {
  const needs = rows.map((r, i) => {
    const room = 2 * halves[i]! + RANGE_AIR + EDGE;
    return { row: r, left: room - zeroShare * plot, right: room - (1 - zeroShare) * plot };
  });
  const left = Math.max(least[0], ...needs.filter((n) => n.row.high <= 0).map((n) => n.left));
  const right = Math.max(least[1], ...needs.filter((n) => n.row.low >= 0).map((n) => n.right));
  const crossing = needs.filter((n) => n.row.low < 0 && n.row.high > 0);
  // For each left gap worth trying, the right gap that holds the bars it leaves out.
  const kept = [left, ...crossing.map((n) => n.left).filter((l) => l > left)]
    .map((l): [number, number] => [
      l,
      Math.max(right, ...crossing.filter((n) => n.left > l).map((n) => n.right)),
    ])
    .reduce((best, gaps) => (gaps[0] + gaps[1] < best[0] + best[1] ? gaps : best));
  return [[left, right], kept];
}

// The top line at the largest size at which it is one line, else wrapped at the smallest.
function headerOf(data: ConfidenceIntervalData, width: number, family: string) {
  const sizes = width < 1000 ? [22, 20] : [24, 22, 20];
  let last: { lines: string[]; size: number } | undefined;
  for (const size of sizes) {
    const wrapped = wrapWords(topLine(data), family, size, 500, width - 2 * PAD);
    if (!('lines' in wrapped)) continue;
    last = { lines: wrapped.lines, size };
    if (wrapped.lines.length === 1) break;
  }
  return last;
}

export function layoutInterval(
  data: ConfidenceIntervalData,
  width: number,
  height: number,
  family: string,
): IntervalLayout | undefined {
  const header = headerOf(data, width, family);
  if (!header) return undefined;
  const lineHeight = Math.round(header.size * 1.3);
  const firstTop = TOP + (header.lines.length - 1) * lineHeight;
  const count = data.rows.length;
  const rowHeight = Math.min(MOST_ROW, (height - BOTTOM - firstTop) / count);
  if (rowHeight < LEAST_ROW) return undefined;
  // The block of top line, rows and scale sits in the middle of the slot.
  const offset = Math.max(0, (height - BOTTOM - firstTop - rowHeight * count) / 2);
  const top = firstTop + offset;
  const bottom = top + rowHeight * count;

  const measure = (text: string, size: number, weight: number) =>
    textWidth(text, family, size, weight);
  const rows = writtenRows(data);
  const narrow = width < 1000;
  const [from, to] = scaleEnds(data.rows);
  // A scale too short to be cut into steps (every end a hair from 0) has the tick at 0 only.
  const scale =
    to - from < SHORTEST_SCALE
      ? { lo: from, hi: to, step: 0, values: [0] }
      : ticksFor([from, to], 4, false);
  const labels = (scale.step === 0 ? ['0'] : tickWords(scale)).map((word, i) =>
    scale.values[i]! > 0 ? `+${word}` : word,
  );
  const widestLabel = Math.max(...labels.map((l) => measure(l, TICK_SIZE, 400)));
  const least: [number, number] = [
    Math.max(narrow ? 44 : 64, widestLabel / 2 + 14),
    Math.max(narrow ? 50 : 80, widestLabel / 2 + 14),
  ];
  const halves = rows.map((r) => measure(r.range, RANGE_SIZE, RANGE_WEIGHT) / 2);
  const zeroShare = -scale.lo / (scale.hi - scale.lo);

  // The middle of each range's words in a plot with these gaps around it, or undefined when one has no place.
  const rangesIn = (left: number, right: number, gapLeft: number, gapRight: number) => {
    const x = (value: number) =>
      left + ((value - scale.lo) / (scale.hi - scale.lo)) * (right - left);
    const bounds = { from: left - gapLeft + EDGE, to: right + gapRight - EDGE };
    const middles = data.rows.map((row, i) =>
      rangeMiddle(row, {
        ...bounds,
        mid: (x(row.low) + x(row.high)) / 2,
        zero: x(0),
        half: halves[i]!,
      }),
    );
    if (!middles.every((m) => m !== undefined)) return undefined;
    return { x, bounds, rangeX: middles };
  };

  // The names and results at the largest type that leaves the plot its share, or failing that its least width, and every
  // range a place.
  const place = () => {
    for (const plot of [Math.max(LEAST_PLOT, width * PLOT_SHARE), LEAST_PLOT])
      for (const type of RESULT_TYPES) {
        if (rowHeight < type.leastRow || (narrow && type.effectSize > 32)) continue;
        if (!narrow && type.stacked && type.effectSize === 32) continue;
        const effectW = Math.max(...rows.map((r) => measure(r.effect, type.effectSize, 700)));
        const resultW = Math.max(...rows.map((r) => measure(r.verdict, type.resultSize, 600)));
        const resultsW = type.stacked ? Math.max(effectW, resultW) : effectW + BESIDE_GAP + resultW;
        for (const [gapLeft, gapRight] of gapsFor(data.rows, halves, { zeroShare, plot, least })) {
          const names = placeCountedRows(data.rows, data.of, {
            rowHeight,
            maxWidth: width - 2 * PAD - gapLeft - gapRight - resultsW - plot,
            family,
          });
          if (!names) continue;
          const left = PAD + names.width + gapLeft;
          const right = width - PAD - resultsW - gapRight;
          const ranges = rangesIn(left, right, gapLeft, gapRight);
          if (ranges) return { names, type, resultW, left, right, ...ranges };
        }
      }
    return undefined;
  };
  const placed = place();
  if (!placed) return undefined;
  const { names, type, resultW, left, right, x, bounds, rangeX } = placed;
  const zero = x(0);

  // Ticks too close for their words are written every second, third, … one, always counted from 0.
  const zeroAt = scale.values.indexOf(0);
  const spacing = (right - left) / (scale.values.length - 1);
  const every = Math.max(1, Math.ceil((widestLabel + 16) / spacing));
  const half = measure(NO_CHANGE, HEADING_SIZE, 600) / 2;
  const words = directions(data).map((d) => measure(d, DIRECTION_SIZE, 600));
  if (words[0]! + words[1]! + 16 > right - left) return undefined;

  return {
    header: { ...header, ys: header.lines.map((_, i) => offset + 40 + i * lineHeight) },
    names,
    type,
    rows,
    centres: data.rows.map((_, i) => top + rowHeight * (i + 0.5)),
    rowHeight,
    top,
    bottom,
    left,
    right,
    x,
    zero,
    noChangeX: Math.min(Math.max(zero, bounds.from + half), bounds.to - half),
    ticks: scale.values.map((v, i) => ({
      x: x(v),
      label: (i - zeroAt) % every === 0 ? labels[i] : undefined,
    })),
    rangeX,
    effectX: type.stacked ? width - PAD : width - PAD - resultW - BESIDE_GAP,
    resultX: type.stacked ? width - PAD : width - PAD - resultW,
  };
}
