import { cleanNumber } from '../changeShared';
import type { ScatterData } from '../scatter';
import { axisOf, dotsOf, trendOf, type Axis, type Line } from './geometry';

// Where everything in a scatter goes, in picture pixels. Pure: the caller says how wide a text is.

export type Measure = (text: string, size: number, weight: number) => number;
export type Box = { left: number; right: number; top: number; bottom: number };

export const SIZE = { axis: 26, tick: 26, legend: 26, name: 28 } as const;
export const RING = 15;
// The part of a line of text above and below its baseline, as the browser boxes it.
const ASCENT = 0.99;
const DESCENT = 0.26;

const EDGE = 24;
const LEGEND_Y = 72;
const LEGEND_LINE = 36;
const PLOT_TOP = 112;
// Under the plot: the x ticks and the x axis's name.
const UNDER = 104;
export const TICK_BELOW = 44;
const LEAST_TICK_AIR = 16;
// How far past the plot's top and bottom a name may reach: clear of the legend above and of the x ticks below.
const OVER_TOP = 20;
const UNDER_BOTTOM = 18;

export type Anchor = 'start' | 'middle' | 'end';
export type Placed = { x: number; y: number; anchor: Anchor };
export type Side = 'right' | 'left' | 'above' | 'below';
export type NamePlace = Placed & {
  side: Side;
  box: Box;
  label: string;
  group: number;
  dot: number;
  ring: { x: number; y: number };
};
export type LegendItem = { group: number; x: number; y: number; nameX: number; countX: number };

export type ScatterLayout = {
  left: number;
  right: number;
  top: number;
  bottom: number;
  x: Axis;
  y: Axis;
  // The place of a value on each axis.
  atX(value: number): number;
  atY(value: number): number;
  legend: LegendItem[];
  trend?: { line: Line; word: Placed };
  names: NamePlace[];
  yTitle: Placed;
  xTitle: Placed;
};

export type Laid = { layout: ScatterLayout } | { refused: string };

export const NO_FIT =
  "The scatter doesn't fit this slot: shorten the axis names or the group names, or put it in a wider slot.";
export const noRoomFor = (label: string): string =>
  `The scatter has no room for the name "${label}" beside its dot: name fewer dots, shorten the name, or use a wider slot.`;

export const yTitleOf = (data: ScatterData) => `↑ ${data.y}`;
export const xTitleOf = (data: ScatterData) => `${data.x} →`;
export const TREND = 'Trend';
export const countWords = (count: number) => String(count);

const textBox = (at: Placed, width: number, size: number): Box => {
  const left = at.anchor === 'start' ? at.x : at.anchor === 'end' ? at.x - width : at.x - width / 2;
  return {
    left,
    right: left + width,
    top: at.y - size * ASCENT,
    bottom: at.y + size * DESCENT,
  };
};

const around = (x: number, y: number, r: number): Box => ({
  left: x - r,
  right: x + r,
  top: y - r,
  bottom: y + r,
});

export const hits = (a: Box, b: Box): boolean =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
const within = (a: Box, b: Box): boolean =>
  a.left >= b.left && a.right <= b.right && a.top >= b.top && a.bottom <= b.bottom;

// The legend in one line from the plot's left edge, or two. Undefined when it needs more.
function placeLegend(data: ScatterData, left: number, width: number, measure: Measure) {
  const items: LegendItem[] = [];
  let at = left;
  let line = 0;
  for (const [group, { name, highlight, dots }] of data.groups.entries()) {
    const nameWidth = measure(name, SIZE.legend, highlight ? 700 : 600);
    const wide = 30 + nameWidth + 10 + measure(countWords(dots.length), SIZE.legend, 400);
    if (at > left && at + wide > width - EDGE) {
      line++;
      at = left;
    }
    if (line > 1 || at + wide > width - EDGE) return undefined;
    const y = LEGEND_Y + line * LEGEND_LINE;
    items.push({ group, x: at + 10, y, nameX: at + 30, countX: at + 30 + nameWidth + 10 });
    at += wide + 38;
  }
  return { items, lines: line + 1 };
}

// The x axis with as many ticks as its words leave air between, and the plot's right edge, pulled in when the last
// word would leave the picture.
function placeX(
  values: readonly number[],
  wanted: number,
  left: number,
  width: number,
  right: number,
  measure: Measure,
) {
  for (let count = wanted; count >= 1; count--) {
    const axis = axisOf(values, count);
    const widths = axis.words.map((word) => measure(word, SIZE.tick, 400));
    // Long words push the plot's ends in, so the first and the last stay on the picture.
    const start = Math.max(left, Math.ceil(widths[0]! / 2) + 8);
    const end = Math.min(right, Math.floor(width - 8 - widths.at(-1)! / 2));
    const step = (end - start) / (widths.length - 1);
    const clear = widths.every(
      (w, i) => i === 0 || step - (w + widths[i - 1]!) / 2 >= LEAST_TICK_AIR,
    );
    if (clear) return { axis, left: start, right: end };
  }
  return undefined;
}

// The part of a text the trend line must not run through: its letters, without the air the line box has round them.
export const inkOf = (box: Box, baseline: number, size: number): Box => ({
  left: box.left,
  right: box.right,
  top: baseline - size * 0.75,
  bottom: baseline + size * 0.25,
});

// Whether any part of the line lies in the box: the line is cut down to each side of the box in turn.
export function crosses({ x1, y1, x2, y2 }: Line, box: Box): boolean {
  let from = 0;
  let to = 1;
  for (const [start, delta, low, high] of [
    [x1, x2 - x1, box.left, box.right],
    [y1, y2 - y1, box.top, box.bottom],
  ] as const) {
    if (delta === 0) {
      if (start <= low || start >= high) return false;
      continue;
    }
    const a = (low - start) / delta;
    const b = (high - start) / delta;
    from = Math.max(from, Math.min(a, b));
    to = Math.min(to, Math.max(a, b));
  }
  return from < to;
}

// How far the Trend word may be moved off the line or a ring, and in what steps.
const STEP = 8;
const MOST_STEPS = 12;

// The places for the Trend word, best first, none of them on a ring. Right of the line's end where the picture is
// wide; otherwise past its end, on the side the line doesn't come from. A place on the line or a ring is also tried a
// small step to the side or further from the end, where that is clear of both. Of those inside the plot: the fewest
// dots, then off the line, then this order. After them come all the other clear steps, for when the names need them.
function trendWordPlaces(
  line: Line,
  falls: boolean,
  wide: boolean,
  bounds: Box,
  rings: readonly Box[],
  dots: readonly Box[],
  measure: Measure,
): Placed[] {
  const width = measure(TREND, SIZE.name, 600);
  const end = { x: line.x2, y: line.y2 };
  const above: Placed = { x: end.x, y: end.y - 18, anchor: 'end' };
  // Low enough to clear the dot that is often at the line's end.
  const below: Placed = { x: end.x, y: end.y + 46, anchor: 'end' };
  const beside: Placed = { x: end.x + 22, y: end.y + 9, anchor: 'start' };
  const inOrder = wide ? [beside, above, below] : falls ? [below, above] : [above, below];
  const read = (at: Placed) => {
    const box = textBox(at, width, SIZE.name);
    return {
      at,
      usable: within(box, bounds) && !rings.some((ring) => hits(box, ring)),
      covers: dots.filter((dot) => hits(box, dot)).length,
      crossed: Number(crosses(line, inkOf(box, at.y, SIZE.name))),
    };
  };
  const clear = (at: Placed) => {
    const found = read(at);
    return found.usable && !found.crossed;
  };
  // The clear places a number of steps from each step's start, nearest first.
  const stepped = (at: Placed): Placed[][] => {
    const outwards = at.y < end.y ? -1 : 1;
    return Array.from({ length: MOST_STEPS }, (_, i) => (i + 1) * STEP)
      .map((step) =>
        [
          { ...at, x: at.x + step },
          { ...at, y: at.y + outwards * step },
          { ...at, x: at.x - step },
        ].filter(clear),
      )
      .filter((places) => places.length > 0);
  };
  const near = inOrder
    .flatMap((at) => (clear(at) ? [at] : [at, ...(stepped(at)[0] ?? [])]))
    .map(read)
    .filter(({ usable }) => usable)
    .sort((a, b) => a.covers - b.covers || a.crossed - b.crossed)
    .map(({ at }) => at);
  const all = [...near, ...inOrder.flatMap((at) => stepped(at).flat())];
  // Without a ring to lie on, the word is drawn even where nothing is inside the plot.
  return all.length === 0 && rings.length === 0 ? [inOrder[0]!] : all;
}

const SIDES: readonly Side[] = ['right', 'left', 'above', 'below'];
const beside = (side: Side, x: number, y: number): Placed =>
  side === 'right'
    ? { x: x + 26, y: y + 10, anchor: 'start' }
    : side === 'left'
      ? { x: x - 26, y: y + 10, anchor: 'end' }
      : { x, y: side === 'above' ? y - 28 : y + 46, anchor: 'middle' };

type Wanted = { label: string; group: number; dot: number; ring: { x: number; y: number } };

// A place for every name: each takes the side that covers the fewest dots and is inside the plot and clear of the
// other names, the rings, the Trend word and the legend; then one the trend line doesn't run through; ties go right,
// left, above, below. A name that finds no side
// sends the ones before it back to their next one. Returns the first name that never found room.
function placeNames(
  wanted: readonly Wanted[],
  dots: readonly Box[],
  taken: readonly Box[],
  line: Line | undefined,
  bounds: Box,
  measure: Measure,
): { places: NamePlace[] } | { noRoom: string } {
  const rings = wanted.map(({ ring }) => around(ring.x, ring.y, RING + 2));
  const choices = wanted.map((name, i) => {
    const width = measure(name.label, SIZE.name, 600);
    const read = (side: Side, at: Placed) => {
      const plain = textBox(at, width, SIZE.name);
      // The halo round the letters.
      const box = { ...plain, left: plain.left - 4, right: plain.right + 4 };
      const covers = dots.filter((d) => hits(d, box)).length;
      const crossed = Number(line !== undefined && crosses(line, inkOf(box, at.y, SIZE.name)));
      return { ...name, ...at, side, box, covers, crossed };
    };
    return SIDES.flatMap((side) => {
      let at = beside(side, name.ring.x, name.ring.y);
      if (at.anchor !== 'middle') return [read(side, at)];
      // A name above or below its dot slides along to stay inside the plot. It stays over or under the dot.
      const half = width / 2 + 4;
      at = { ...at, x: Math.max(bounds.left + half, Math.min(bounds.right - half, at.x)) };
      const near = read(side, at);
      if (!near.crossed) return [near];
      // On the line: also a little further from the dot, where that is clear of it.
      const further = [1, 2, 3]
        .map((n) => read(side, { ...at, y: at.y + (side === 'above' ? -n : n) * STEP }))
        .find((found) => !found.crossed && within(found.box, bounds));
      return further ? [near, further] : [near];
    })
      .filter(
        ({ box }) =>
          within(box, bounds) &&
          !taken.some((other) => hits(box, other)) &&
          !rings.some((ring, j) => j !== i && hits(box, ring)),
      )
      .sort((a, b) => a.covers - b.covers || a.crossed - b.crossed);
  });
  const places: NamePlace[] = [];
  let reached = 0;
  const place = (i: number): boolean => {
    if (i === wanted.length) return true;
    reached = Math.max(reached, i);
    for (const choice of choices[i]!) {
      if (places.some((other) => hits(choice.box, other.box))) continue;
      places.push(choice);
      if (place(i + 1)) return true;
      places.pop();
    }
    return false;
  };
  return place(0) ? { places } : { noRoom: wanted[reached]!.label };
}

export function layoutScatter(
  data: ScatterData,
  width: number,
  height: number,
  measure: Measure,
): Laid {
  const wide = width >= 1000;
  const dots = dotsOf(data);

  const y = axisOf(
    dots.map(([, value]) => value),
    4,
  );
  const yWidest = Math.max(...y.words.map((word) => measure(word, SIZE.tick, 400)));
  const x = placeX(
    dots.map(([value]) => value),
    wide ? 6 : 4,
    Math.max(84, Math.ceil(yWidest) + 2 * EDGE),
    width,
    width - (wide ? 190 : 44),
    measure,
  );
  if (!x) return { refused: NO_FIT };
  const { left, right } = x;
  const legend = placeLegend(data, left, width, measure);
  const yTitleWidth = measure(yTitleOf(data), SIZE.axis, 600);
  const xTitleWidth = measure(xTitleOf(data), SIZE.axis, 600);
  if (!legend || Math.max(yTitleWidth, xTitleWidth) > width - 2 * EDGE) return { refused: NO_FIT };

  const top = PLOT_TOP + (legend.lines - 1) * LEGEND_LINE;
  const bottom = height - UNDER;
  const scale = (axis: Axis, from: number, to: number) => (value: number) =>
    from + ((cleanNumber(value) - axis.ticks.lo) / (axis.ticks.hi - axis.ticks.lo)) * (to - from);
  const atX = scale(x.axis, left, right);
  const atY = scale(y, bottom, top);

  const wanted: Wanted[] = (data.names ?? []).map(({ group, dot, label }) => {
    const index = data.groups.findIndex((g) => g.name === group);
    const [vx, vy] = data.groups[index]!.dots[dot - 1]!;
    return { label, group: index, dot: dot - 1, ring: { x: atX(vx), y: atY(vy) } };
  });
  const bounds = { left, right, top: top - OVER_TOP, bottom: bottom + UNDER_BOTTOM };

  const marks = dots.map(([vx, vy]) => around(atX(vx), atY(vy), 9));
  const fitted = data.trend === false ? undefined : trendOf(dots, y.ticks.lo, y.ticks.hi);
  const line = fitted && {
    x1: atX(fitted.x1),
    y1: atY(fitted.y1),
    x2: atX(fitted.x2),
    y2: atY(fitted.y2),
  };
  const words = line
    ? trendWordPlaces(
        line,
        fitted.y2 < fitted.y1,
        wide,
        { ...bounds, right: width - 8 },
        wanted.map(({ ring }) => around(ring.x, ring.y, RING + 2)),
        marks,
        measure,
      )
    : [];
  const withWord = (word: Placed | undefined) => {
    const taken = word ? [textBox(word, measure(TREND, SIZE.name, 600), SIZE.name)] : [];
    return { word, named: placeNames(wanted, marks, taken, line, bounds, measure) };
  };
  // With a trend, the word must have a place, and the named dots' rings can take them all.
  if (line && words.length === 0) return { refused: noRoomFor(wanted[0]!.label) };
  // The word takes its best place that leaves every name one. With none, the refusal is the best place's.
  let chosen = withWord(words[0]);
  // Other places for the word help only where the names fit without it.
  if ('noRoom' in chosen.named && !('noRoom' in withWord(undefined).named)) {
    for (const word of words.slice(1)) {
      const next = withWord(word);
      if ('noRoom' in next.named) continue;
      chosen = next;
      break;
    }
  }
  const { word, named } = chosen;
  if ('noRoom' in named) return { refused: noRoomFor(named.noRoom) };
  const trend = line && word ? { line, word } : undefined;

  return {
    layout: {
      left,
      right,
      top,
      bottom,
      x: x.axis,
      y,
      atX,
      atY,
      legend: legend.items,
      ...(trend ? { trend } : {}),
      names: named.places,
      yTitle: { x: EDGE, y: 34, anchor: 'start' },
      xTitle: { x: Math.max(right, EDGE + xTitleWidth), y: height - 18, anchor: 'end' },
    },
  };
}
