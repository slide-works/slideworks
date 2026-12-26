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

// Right of the line's end where the picture is wide; otherwise past its end, on the side the line doesn't come from.
function placeTrendWord(
  end: { x: number; y: number },
  falls: boolean,
  wide: boolean,
  bounds: Box,
  rings: readonly Box[],
  measure: Measure,
): Placed {
  const width = measure(TREND, SIZE.name, 600);
  const above: Placed = { x: end.x, y: end.y - 18, anchor: 'end' };
  // Low enough to clear the dot that is often at the line's end.
  const below: Placed = { x: end.x, y: end.y + 46, anchor: 'end' };
  const beside: Placed = { x: end.x + 22, y: end.y + 9, anchor: 'start' };
  const inOrder = wide ? [beside, above, below] : falls ? [below, above] : [above, below];
  const inside = inOrder.filter((at) => within(textBox(at, width, SIZE.name), bounds));
  return (
    inside.find((at) => !rings.some((ring) => hits(textBox(at, width, SIZE.name), ring))) ??
    inside[0] ??
    inOrder[0]!
  );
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
// other names, the rings, the Trend word and the legend; ties go right, left, above, below. A name that finds no side
// sends the ones before it back to their next one. Returns the first name that never found room.
function placeNames(
  wanted: readonly Wanted[],
  dots: readonly Box[],
  taken: readonly Box[],
  bounds: Box,
  measure: Measure,
): { places: NamePlace[] } | { noRoom: string } {
  const rings = wanted.map(({ ring }) => around(ring.x, ring.y, RING + 2));
  const choices = wanted.map((name, i) => {
    const width = measure(name.label, SIZE.name, 600);
    return SIDES.map((side) => {
      const at = beside(side, name.ring.x, name.ring.y);
      const plain = textBox(at, width, SIZE.name);
      // The halo round the letters.
      const box = { ...plain, left: plain.left - 4, right: plain.right + 4 };
      return { ...name, ...at, side, box, covers: dots.filter((d) => hits(d, box)).length };
    })
      .filter(
        ({ box }) =>
          within(box, bounds) &&
          !taken.some((other) => hits(box, other)) &&
          !rings.some((ring, j) => j !== i && hits(box, ring)),
      )
      .sort((a, b) => a.covers - b.covers);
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
    from + ((value - axis.ticks.lo) / (axis.ticks.hi - axis.ticks.lo)) * (to - from);
  const atX = scale(x.axis, left, right);
  const atY = scale(y, bottom, top);

  const wanted: Wanted[] = (data.names ?? []).map(({ group, dot, label }) => {
    const index = data.groups.findIndex((g) => g.name === group);
    const [vx, vy] = data.groups[index]!.dots[dot - 1]!;
    return { label, group: index, dot: dot - 1, ring: { x: atX(vx), y: atY(vy) } };
  });
  const bounds = { left, right, top: top - OVER_TOP, bottom: bottom + UNDER_BOTTOM };

  let trend: ScatterLayout['trend'];
  const fitted = data.trend === false ? undefined : trendOf(dots, y.ticks.lo, y.ticks.hi);
  if (fitted) {
    const line = { x1: atX(fitted.x1), y1: atY(fitted.y1), x2: atX(fitted.x2), y2: atY(fitted.y2) };
    const word = placeTrendWord(
      { x: line.x2, y: line.y2 },
      fitted.y2 < fitted.y1,
      wide,
      { ...bounds, right: width - 8 },
      wanted.map(({ ring }) => around(ring.x, ring.y, RING + 2)),
      measure,
    );
    trend = { line, word };
  }

  const taken = trend ? [textBox(trend.word, measure(TREND, SIZE.name, 600), SIZE.name)] : [];
  const marks = dots.map(([vx, vy]) => around(atX(vx), atY(vy), 9));
  const named = placeNames(wanted, marks, taken, bounds, measure);
  if ('noRoom' in named) return { refused: noRoomFor(named.noRoom) };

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
