import { formatTick, niceTicks, type Ticks } from '../../../slides/charts/scale';
import { asGiven, type Measure } from '../timeShared';
import { FLAG_WORD, type TraceData } from './types';
import { endOf } from './words';

// Nothing is scaled afterwards: a trace that does not fit its slot at these sizes is refused, so no text ends under 20 px.
export const MIN_BAR = 8;
export const PILL_SIZE = 20;
const INSET = 16;
const MIN_CHART = 420;
const NAME_GAP = 24;
const LABEL_GAP = 12;
const MIN_PITCH = 32;
const MAX_PITCH = 64;
const TICK_GAP = 14;

export type Row = {
  index: number; // the span, or spans.length for the comparison
  top: number;
  height: number;
  nameX: number;
  pillX?: number;
  pillW?: number;
  barX: number;
  barW: number;
  barY: number;
  barH: number;
  text: string;
  textW: number;
  place: 'inside' | 'right' | 'left';
  textX: number;
};
export type Tick = { value: number; label: string; x: number; w: number };
export type Placed = {
  size: number;
  lineHeight: number;
  pitch: number;
  axis: { x0: number; x1: number; hi: number; tickY: number; labelY: number };
  ticks: Tick[];
  rows: Row[];
};
export type Result = { placed: Placed } | { error: string };

export type Look = {
  // Whether the label of span i can be written inside its bar and still read at 4.5:1.
  inside(spanIndex: number): boolean;
};

const pillWidth = (measure: Measure, word: string) => measure(word, 600, PILL_SIZE) + 20;

// The least row pitch at which a larger type size is tried (SW-1659); today's 22 (pitch 46 or more) and 20 stay the last steps.
const LARGER = [
  { size: 26, pitch: 58 },
  { size: 24, pitch: 52 },
] as const;

// Writes the names and lengths at the largest size the slot has room for: a larger step is taken only where the rows are tall
// enough and everything still fits at it, else today's size, so nothing that fits today is refused or gets smaller.
export function layoutTrace(
  data: TraceData,
  measure: Measure,
  slot: { width: number; height: number },
  look: Look,
): Result {
  for (const step of LARGER) {
    const result = layoutTraceAt(data, measure, slot, look, step);
    if ('placed' in result) return result;
  }
  return layoutTraceAt(data, measure, slot, look, undefined);
}

function layoutTraceAt(
  data: TraceData,
  measure: Measure,
  slot: { width: number; height: number },
  look: Look,
  larger: (typeof LARGER)[number] | undefined,
): Result {
  const { spans, unit } = data;
  const rowsCount = spans.length + (data.compare === undefined ? 0 : 1);
  const probe = 20;
  const lineAt = (size: number) => Math.round(size * 1.2);
  const PAD = 12;
  const tickOffset = lineAt(probe) + 6;
  const rowsOffset = PAD + tickOffset + 8 + 8;
  const room = slot.height - rowsOffset - PAD;
  const pitch = Math.min(MAX_PITCH, Math.floor(room / rowsCount));
  if (pitch < MIN_PITCH)
    return {
      error: `data.spans: too many for this picture: ${rowsCount} rows need ${MIN_PITCH * rowsCount + rowsOffset + PAD} px of height and the slot has ${slot.height}. Use fewer spans or a taller slot`,
    };
  if (larger !== undefined && pitch < larger.pitch) return { error: 'too tight for a larger size' };
  const size = larger !== undefined ? larger.size : pitch >= 46 ? 22 : 20;
  const lineHeight = lineAt(size);
  const barH = Math.min(pitch - 10, 40);
  // The block of axis and rows is centred in the slot's height.
  const off = Math.floor((slot.height - (rowsOffset + rowsCount * pitch + PAD)) / 2);
  const labelY = PAD + off;
  const tickY = labelY + tickOffset;
  const rowsTop = rowsOffset + off;

  const depth: number[] = [];
  spans.forEach((s, i) => {
    const p = s.parent === undefined ? -1 : spans.findIndex((o) => o.name === s.parent);
    depth[i] = p < 0 ? 0 : depth[p]! + 1;
  });
  const nameW = spans.map((s) => measure(s.name, 600, size));
  const lengthText = [
    ...spans.map((s) => s.duration),
    ...(data.compare === undefined ? [] : [data.compare.total]),
  ].map((d) => `${asGiven(d)} ${unit}`);
  const lengthW = lengthText.map((t) => measure(t, 600, size));
  const flagW = spans.map((s) =>
    s.kind === undefined || s.kind === 'normal'
      ? 0
      : LABEL_GAP + pillWidth(measure, FLAG_WORD[s.kind]),
  );
  // A length that cannot be written inside its bar (the comparison's never is) stands beside it, so the axis is made short
  // enough for it to fit at the right of its bar, wherever that bar ends.
  const beside = lengthW.flatMap((_, i) => (i >= spans.length || !look.inside(i) ? [i] : []));
  const nameMax = slot.width - INSET * 2 - MIN_CHART - NAME_GAP;
  const compareW = data.compare === undefined ? 0 : measure(data.compare.label, 600, size);
  let step = 0;
  let nameCol = Infinity;
  let widest = 0;
  for (const candidate of [28, 20, 12]) {
    const widths = spans.map((_, i) => depth[i]! * candidate + nameW[i]! + flagW[i]!);
    const col = Math.max(compareW, ...widths);
    if (col <= nameMax) {
      step = candidate;
      nameCol = col;
      break;
    }
    widest = widths.indexOf(Math.max(...widths));
    if (candidate === 12) nameCol = col;
  }
  if (step === 0 && data.compare !== undefined && compareW >= nameCol)
    return {
      error: `data.compare.label: "${data.compare.label}" is too wide for this picture: it needs ${Math.ceil(compareW)} px of the ${slot.width} px and the bars need the rest. Shorten the label or use a wider slot`,
    };
  if (step === 0)
    return {
      error: `data.spans[${widest}].name: "${spans[widest]!.name}" with its indent is too wide for this picture: it needs ${Math.ceil(nameCol)} px of the ${slot.width} px and the bars need the rest. Shorten the name, use fewer levels of parents, or use a wider slot`,
    };

  const x0 = INSET + nameCol + NAME_GAP;
  const max = Math.max(endOf(data), data.compare?.total ?? 0);
  let ticks: Ticks = niceTicks(0, max, 2);
  let tickList: Tick[] = [];
  let x1 = 0;
  for (const target of [5, 4, 3, 2]) {
    ticks = niceTicks(0, max, target);
    // A time axis keeps plain numbers (1,400 ms, not 1.4K ms): the compact unit is switched off by the largest value given.
    const labels = ticks.values.map((value) => {
      const label = formatTick(value, ticks.step, 0) + (value === 0 ? '' : ` ${unit}`);
      return { value, label, w: measure(label, 500, 20) };
    });
    // The axis ends where the last tick's label still has its room inside the picture, and a bar that is only just visible too.
    x1 = slot.width - INSET - Math.max(MIN_BAR, labels.at(-1)!.w / 2);
    // Each length beside its bar: the bar's right end plus the length fits before the picture's edge.
    let chartMax = x1 - x0;
    for (const i of beside) {
      const span = i < spans.length ? spans[i]! : undefined;
      const s = (span?.start ?? 0) / ticks.hi;
      const d = (span?.duration ?? data.compare!.total) / ticks.hi;
      const room = slot.width - INSET - LABEL_GAP - lengthW[i]! - x0;
      if (s + d > 0) chartMax = Math.min(chartMax, room / (s + d));
      if (s > 0) chartMax = Math.min(chartMax, (room - MIN_BAR) / s);
    }
    x1 = x0 + Math.max(chartMax, 200);
    tickList = labels.map((l) => ({ ...l, x: x0 + (l.value / ticks.hi) * (x1 - x0) }));
    const apart = tickList.every(
      (t, i) => i === 0 || t.x - tickList[i - 1]!.x >= (t.w + tickList[i - 1]!.w) / 2 + TICK_GAP,
    );
    if (apart) break;
  }
  const chart = x1 - x0;
  const scale = (v: number) => (v / ticks.hi) * chart;

  const rows: Row[] = [];
  const build = (i: number, compare: boolean): Row | { error: string } => {
    const span = compare ? undefined : spans[i]!;
    const start = compare ? 0 : span!.start;
    const duration = compare ? data.compare!.total : span!.duration;
    const barX = x0 + scale(start);
    const barW = Math.max(MIN_BAR, scale(duration));
    const text = lengthText[i]!;
    const textW = lengthW[i]!;
    const top = rowsTop + rows.length * pitch;
    let place: Row['place'];
    let textX = barX + barW + LABEL_GAP;
    if (!compare && look.inside(i) && barW >= textW + 20) {
      place = 'inside';
      textX = barX + barW - 10 - textW;
    } else if (textX + textW <= slot.width - INSET) place = 'right';
    else if (barX - LABEL_GAP - textW >= x0) {
      place = 'left';
      textX = barX - LABEL_GAP - textW;
    } else
      return {
        error: `data.${compare ? 'compare' : `spans[${i}]`}: no room to write "${text}" beside its bar in this picture. Use a wider slot or fewer spans`,
      };
    const flag =
      span?.kind === undefined || span.kind === 'normal' ? undefined : FLAG_WORD[span.kind];
    const nameX = INSET + (compare ? 0 : depth[i]! * step);
    return {
      index: i,
      top,
      height: pitch,
      nameX,
      ...(flag === undefined
        ? {}
        : { pillX: nameX + nameW[i]! + LABEL_GAP, pillW: pillWidth(measure, flag) }),
      barX,
      barW,
      barY: top + (pitch - barH) / 2,
      barH,
      text,
      textW,
      place,
      textX,
    };
  };
  for (let i = 0; i < spans.length; i++) {
    const row = build(i, false);
    if ('error' in row) return row;
    rows.push(row);
  }
  if (data.compare !== undefined) {
    const row = build(spans.length, true);
    if ('error' in row) return row;
    rows.push(row);
  }
  return {
    placed: {
      size,
      lineHeight,
      pitch,
      axis: { x0, x1, hi: ticks.hi, tickY, labelY },
      ticks: tickList,
      rows,
    },
  };
}
