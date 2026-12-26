import type { Ticks } from '../../../slides/charts/scale';
import { MINUS, numberScale, textWidth, ticksFor, withUnit } from '../changeShared';
import { headingOf, placeCountedRows, type CountedRowsLayout } from '../countedRows';
import { valueWriter } from '../valueWriter';
import type { BoxPlotData } from '../box-plot';

// Where everything in a box plot goes, worked out from the data and the slot alone. Sizes are slide pixels.

export const SIDE = 24;
// The room above the rows (the headings and the comparison's name) and below them (the ticks).
const HEAD = 58;
const FOOT = 58;
const MAX_ROW = 112;
// Extra height of the highlighted row: its words in one line over the box, or one over and one under.
const EXTRA = { beside: 44, stacked: 84 } as const;
// Under this width "1 in 20" has no place beside "Half of".
const NARROW = 1000;
// From this width the scale has more ticks.
const WIDE = 1200;
// Between the names and the plot.
const NAME_GAP = 44;
const LEAST_TRACK = 200;
// The shares of the slot the names may take, tried in turn: narrower names leave the words more room.
const NAME_SHARES = [0.4, 0.3, 0.22] as const;
// The air between two texts on one line.
const AIR = 16;
export const WORDS_SIZE = 26;
export const TICK_SIZE = 26;
export const END_SIZE = 26;
export const COMPARE_SIZE = 26;
export const HEADING_SIZE = 22;
export const TYPICAL_SIZE = 30;
export const LEAD_SIZE = 38;
// From the end of a row's line to its number.
export const END_GAP = 18;
export const TYPICAL = 'Typical';

type Placed = { text: string; x: number };

export type BoxRow = {
  top: number;
  height: number;
  centre: number;
  p5: number;
  p25: number;
  p50: number;
  p75: number;
  p95: number;
  typical: string;
  // The 95th percentile's number after the line. The highlighted row says it in words instead.
  end?: string;
  // The words of the highlighted row: `half` is centred on x; `tail` starts at x, or ends there when it is under the row.
  words?: {
    half: Placed & { y: number };
    tail: Placed & { y: number; anchor: 'start' | 'end' };
  };
};

export type BoxPlotLayout = {
  names: CountedRowsLayout;
  rows: BoxRow[];
  top: number;
  bottom: number;
  boxHeight: number;
  headerY: number;
  // Each is a gridline at `at` with its number centred on x.
  ticks: (Placed & { at: number })[];
  compare?: Placed & { at: number };
  // Every number in words, with its unit, for the reader who can't see the picture.
  spoken: string[];
};

// Every text the picture can draw, so that all of them have their fonts before anything is measured.
export function textsOf(data: BoxPlotData): string[] {
  const words = wordsOf(data);
  // Either tick count, with and without the unit: which one is drawn depends on the width.
  const ticks = [4, 6].flatMap((count) =>
    tickNumbers(ticksFor(words.values, count, true), words.values),
  );
  return [
    ...data.rows.flatMap((r) => [r.label, `${r.n.toLocaleString('en')} ${data.of}`]),
    headingOf(data.of),
    TYPICAL,
    ...words.rows.flatMap((r) => [r.typical, r.end, r.half, r.tail]),
    ...ticks,
    ...ticks.map((word) => withUnit(word, data.unit)),
    ...(words.compare === undefined ? [] : [words.compare]),
  ];
}

const FULL = new Intl.NumberFormat('en', { maximumSignificantDigits: 12 });

// A number with nothing rounded off but float noise: a tiny value is never 0 and two close ones never read the same.
const full = (value: number): string => FULL.format(value).replace('-', MINUS);

// The numbers of a picture as it writes them.
function wordsOf({ rows, compare, unit, of }: BoxPlotData) {
  const values = [
    ...rows.flatMap((r) => [r.p5, r.p25, r.p50, r.p75, r.p95]),
    ...(compare ? [compare.value] : []),
  ];
  const writer = valueWriter(values, unit);
  // A currency sign goes in front of each number; any other unit is said once, at the end.
  const inFront = unit !== undefined && withUnit('1', unit).startsWith(unit);
  // For the reader who can't see the picture, who has no line to tell two rounded numbers apart by.
  const say = (value: number) => withUnit(full(value), unit);
  return {
    values,
    compare: compare && `${compare.name} ${writer.write(compare.value, { unit: inFront })}`,
    rows: rows.map((r) => ({
      typical: writer.write(r.p50),
      end: writer.write(r.p95, { unit: inFront }),
      half: `Half of ${of}: ${writer.write(r.p25, { unit: inFront })} to ${writer.write(r.p75)}`,
      tail: `1 in 20: over ${writer.write(r.p95)}`,
      spoken: `${r.label}, ${r.n.toLocaleString('en')} ${of}: typical ${say(r.p50)}, half of ${of} ${say(r.p25)} to ${say(r.p75)}, 5th percentile ${say(r.p5)}, 95th percentile ${say(r.p95)}.`,
    })),
    spokenCompare: compare && `${compare.name}: ${say(compare.value)}.`,
  };
}

const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high);

// The ticks' numbers, in K, M or B where the rows write their values so: `written` is what the rows' writer got. Written
// in full, so a step of a ten millionth is not a row of zeros.
function tickNumbers({ values }: Ticks, written: readonly number[]): string[] {
  const { suffix, scaled } = numberScale(written);
  return values.map((v) => (v === 0 ? '0' : `${full(scaled(v))}${suffix}`));
}

// The ticks whose words stay clear of each other: every one, else every second, and so on, counted from zero. The unit is
// on the last one.
function labelledTicks(
  scale: Ticks,
  written: readonly number[],
  at: (value: number) => number,
  width: number,
  unit: string | undefined,
  family: string,
): BoxPlotLayout['ticks'] | undefined {
  const words = tickNumbers(scale, written);
  const zero = Math.max(0, scale.values.indexOf(0));
  for (let stride = 1; stride < words.length; stride++) {
    const shown = words.map((_, i) => i).filter((i) => (i - zero) % stride === 0);
    if (shown.length < 2) continue;
    const placed = shown.map((i, n) => {
      const text = n === shown.length - 1 ? withUnit(words[i]!, unit) : words[i]!;
      const half = textWidth(text, family, TICK_SIZE, 400) / 2;
      const x = clamp(at(scale.values[i]!), SIDE + half, width - SIDE - half);
      return { i, text, x, half };
    });
    if (placed.some((p, n) => n > 0 && p.x - p.half - AIR < placed[n - 1]!.x + placed[n - 1]!.half))
      continue;
    return placed.map(({ i, text, x }) => ({ at: at(scale.values[i]!), x, text }));
  }
  return undefined;
}

// One arrangement: names no wider than `nameMax`, the two sentences on one line or on two. Gives undefined when a text
// has no place.
function placeAt(
  data: BoxPlotData,
  width: number,
  height: number,
  family: string,
  arrangement: keyof typeof EXTRA,
  nameShare: number,
): BoxPlotLayout | undefined {
  const { unit } = data;
  const words = wordsOf(data);
  const scale = ticksFor(words.values, width < WIDE ? 4 : 6, true);
  const widthOf = (text: string, size: number, weight: number) =>
    textWidth(text, family, size, weight);
  const lead = data.rows.findIndex((r) => r.highlight === true);
  const extra = lead < 0 ? 0 : EXTRA[arrangement];
  const rowHeight = Math.min(MAX_ROW, (height - HEAD - FOOT - extra) / data.rows.length);

  const typicalW = widthOf(TYPICAL, HEADING_SIZE, 600);
  const valueW = Math.max(
    typicalW,
    ...words.rows.map((r, i) => widthOf(r.typical, i === lead ? LEAD_SIZE : TYPICAL_SIZE, 700)),
  );
  const endW = Math.max(
    0,
    ...words.rows.map((r, i) => (i === lead ? 0 : widthOf(r.end, END_SIZE, 400))),
  );
  const gap = Math.max(width < NARROW ? 74 : 96, END_GAP + endW + 24);
  const right = width - SIDE - valueW - gap;
  const nameMax = Math.min(Math.round(width * nameShare), right - SIDE - NAME_GAP - LEAST_TRACK);
  const names = placeCountedRows(data.rows, data.of, { rowHeight, maxWidth: nameMax, family });
  if (!names) return undefined;
  const left = SIDE + names.width + NAME_GAP;

  const used = rowHeight * data.rows.length + extra;
  const top = HEAD + Math.max(0, (height - HEAD - FOOT - used) / 2);
  const bottom = top + used;
  const headerY = top - 20;

  const { lo, hi } = scale;
  const at = (v: number) => left + ((v - lo) / (hi - lo)) * (right - left);
  const ticks = labelledTicks(scale, words.values, at, width, unit, family);
  if (!ticks) return undefined;

  // The comparison's name stays off the count column's heading and off `Typical`.
  let compare: BoxPlotLayout['compare'];
  if (data.compare && words.compare !== undefined) {
    const half = widthOf(words.compare, COMPARE_SIZE, 600) / 2;
    const from = names.beside ? SIDE + names.width + AIR : SIDE;
    const to = width - SIDE - typicalW - AIR;
    if (to - from < 2 * half) return undefined;
    const x = at(data.compare.value);
    compare = { text: words.compare, at: x, x: clamp(x, from + half, to - half) };
  }

  const boxHeight = Math.min(46, rowHeight * 0.52);
  const rows: BoxRow[] = [];
  let y = top;
  for (const [i, r] of data.rows.entries()) {
    const own = i === lead ? extra : 0;
    // The words over the box need their room above the row's middle; under the box, below it.
    const above = arrangement === 'beside' ? own : own / 2;
    const centre = y + above + rowHeight / 2;
    const written = words.rows[i]!;
    const row: BoxRow = {
      top: y,
      height: rowHeight + own,
      centre,
      p5: at(r.p5),
      p25: at(r.p25),
      p50: at(r.p50),
      p75: at(r.p75),
      p95: at(r.p95),
      typical: written.typical,
    };
    if (i !== lead) row.end = written.end;
    else {
      const halfW = widthOf(written.half, WORDS_SIZE, 700);
      const tailW = widthOf(written.tail, WORDS_SIZE, 600);
      // Right of every name, so a name of several lines is never under the words.
      const from = SIDE + names.width + AIR;
      const to = width - SIDE;
      // Above the box, and above the larger number at the right, which the words may reach over.
      const over = centre - Math.max(boxHeight / 2 + 16, 34);
      const wanted = Math.max((row.p25 + row.p75) / 2, left + halfW / 2);
      if (arrangement === 'beside') {
        const apart = 40;
        if (from + halfW + apart + tailW > to) return undefined;
        const x = clamp(wanted, from + halfW / 2, to - tailW - apart - halfW / 2);
        const start = clamp(row.p95 - 20, x + halfW / 2 + apart, to - tailW);
        row.words = {
          half: { text: written.half, x, y: over },
          tail: { text: written.tail, x: start, y: over, anchor: 'start' },
        };
      } else {
        if (from + Math.max(halfW, tailW) > to) return undefined;
        const x = clamp(wanted, from + halfW / 2, to - halfW / 2);
        const end = clamp(Math.min(right + 30, row.p95 + 20), from + tailW, to);
        row.words = {
          half: { text: written.half, x, y: over },
          tail: { text: written.tail, x: end, y: centre + boxHeight / 2 + 36, anchor: 'end' },
        };
      }
    }
    rows.push(row);
    y += row.height;
  }

  return {
    names,
    rows,
    top,
    bottom,
    boxHeight,
    headerY,
    ticks,
    compare,
    spoken: [
      ...words.rows.map((r) => r.spoken),
      ...(words.spokenCompare === undefined ? [] : [words.spokenCompare]),
    ],
  };
}

// The first arrangement that holds every text clear of every other, or undefined when none does, so the picture is
// refused. "1 in 20" goes beside "Half of" in a wide slot and under the row otherwise.
export function layoutBoxPlot(
  data: BoxPlotData,
  width: number,
  height: number,
  family: string,
): BoxPlotLayout | undefined {
  const arrangements = width < NARROW ? (['stacked'] as const) : (['beside', 'stacked'] as const);
  for (const share of NAME_SHARES)
    for (const arrangement of arrangements) {
      const layout = placeAt(data, width, height, family, arrangement, share);
      if (layout) return layout;
    }
  return undefined;
}
