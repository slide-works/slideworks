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

// Where the Trend word slides back along its line: the gap between the line and the nearest edge of the word, and the
// steps it goes in.
const GAP = 10;
const SLIDE = 4;
// How much further than the line a ring or a name should be. A name stands about that close to its ring, and a line of
// text to the next: any nearer, the word can read as theirs, above all where the line is cut under a name. Where no
// place has that much room, the word only has to be clearly nearer to the line.
const ROOMS = [SIZE.name, 4] as const;
// A dot closer to the word's letters than this looks to touch it.
const NEAR = 8;
// The clear height between the line's end and the letters of a word above or below it.
const END_GAP = 18;

type Point = { x: number; y: number };
export type WordPlace = Placed & {
  // The line box, which nothing else may touch, and the letters, which are what the eye reads.
  box: Box;
  letters: Box;
  // From the letters to the line, and to the nearest ring.
  off: number;
  toRing: number;
};

// The letters of the word, which has none that go under the baseline.
const lettersOf = (box: Box, baseline: number): Box => ({
  left: box.left,
  right: box.right,
  top: baseline - SIZE.name * 0.75,
  bottom: baseline,
});

const boxGap = (a: Box, b: Box): number =>
  Math.hypot(
    Math.max(0, a.left - b.right, b.left - a.right),
    Math.max(0, a.top - b.bottom, b.top - a.bottom),
  );
const pointGap = (box: Box, { x, y }: Point): number =>
  boxGap(box, { left: x, right: x, top: y, bottom: y });

// From a box to the nearest point of the line.
function lineGap(line: Line, box: Box): number {
  if (crosses(line, box)) return 0;
  const dx = line.x2 - line.x1;
  const dy = line.y2 - line.y1;
  const toCorners = [box.left, box.right].flatMap((x) =>
    [box.top, box.bottom].map((y) => {
      const along = ((x - line.x1) * dx + (y - line.y1) * dy) / (dx * dx + dy * dy || 1);
      const at = Math.max(0, Math.min(1, along));
      return Math.hypot(x - line.x1 - at * dx, y - line.y1 - at * dy);
    }),
  );
  return Math.min(
    ...toCorners,
    pointGap(box, { x: line.x1, y: line.y1 }),
    pointGap(box, { x: line.x2, y: line.y2 }),
  );
}

// The places right against the line, from its end back, on the first side before the other at each step.
function slidPlaces(line: Line, falls: boolean): Placed[] {
  const length = Math.hypot(line.x2 - line.x1, line.y2 - line.y1);
  if (length === 0) return [];
  const along = { x: (line.x2 - line.x1) / length, y: (line.y2 - line.y1) / length };
  // Square to the line, upwards: the line runs left to right.
  const up = { x: along.y, y: -along.x };
  const down = { x: -up.x, y: -up.y };
  return Array.from({ length: Math.floor(length / SLIDE) + 1 }, (_, i) => i * SLIDE).flatMap(
    (back) =>
      (falls ? [down, up] : [up, down]).map((side): Placed => {
        // The corner of the letters nearest the line.
        const x = line.x2 - back * along.x + GAP * side.x;
        const y = line.y2 - back * along.y + GAP * side.y;
        return {
          x,
          y: side.y < 0 ? y : y + SIZE.name * 0.75,
          anchor: side.x > 0 ? 'start' : 'end',
        };
      }),
  );
}

// The place at the line's end: right of it where the picture is wide; otherwise past it, on the side the line doesn't
// come from.
function endPlace(line: Line, falls: boolean, wide: boolean): Placed {
  if (wide) return { x: line.x2 + 22, y: line.y2 + 9, anchor: 'start' };
  // Either way END_GAP clears the dot that is often at the line's end. Below, the baseline is the letters' height further.
  return {
    x: line.x2,
    y: line.y2 + (falls ? END_GAP + SIZE.name * 0.75 : -END_GAP),
    anchor: 'end',
  };
}

// The good places for the Trend word, best first: inside the plot and nearer to the line than to any ring. The fewest
// dots covered, then the fewest near it, then the place at the end, then the one nearest the end along the line.
function trendWordPlaces(
  line: Line,
  falls: boolean,
  wide: boolean,
  bounds: Box,
  rings: readonly Point[],
  dots: readonly Box[],
  width: number,
): WordPlace[] {
  return [endPlace(line, falls, wide), ...slidPlaces(line, falls)]
    .flatMap((at) => {
      const box = textBox(at, width, SIZE.name);
      if (!within(box, bounds)) return [];
      const letters = lettersOf(box, at.y);
      const off = lineGap(line, letters);
      const toRing = Math.min(...rings.map((ring) => pointGap(letters, ring) - RING - 2));
      if (toRing <= off + ROOMS[1]) return [];
      const covers = dots.filter((dot) => hits(box, dot)).length;
      const near = dots.filter((dot) => boxGap(letters, dot) < NEAR).length;
      return [{ ...at, box, letters, off, toRing, covers, near }];
    })
    .sort((a, b) => a.covers - b.covers || a.near - b.near);
}

// A name the word can be drawn beside: further from it than the line is, by the room asked for.
const clearOfName = (word: WordPlace, name: NamePlace, room: number): boolean =>
  boxGap(word.letters, inkOf(name.box, name.y, SIZE.name)) > word.off + room;

const SIDES: readonly Side[] = ['right', 'left', 'above', 'below'];
const beside = (side: Side, x: number, y: number): Placed =>
  side === 'right'
    ? { x: x + 26, y: y + 10, anchor: 'start' }
    : side === 'left'
      ? { x: x - 26, y: y + 10, anchor: 'end' }
      : { x, y: side === 'above' ? y - 28 : y + 46, anchor: 'middle' };

type Wanted = { label: string; group: number; dot: number; ring: { x: number; y: number } };

// How much further from its dot a name above or below may go, in what steps, to get off the line.
const STEP = 8;

// The sides each name can take, best first: the ones that cover the fewest dots, then those the trend line doesn't run
// through, then right, left, above, below. Each is inside the plot and clear of the other names' rings.
function nameChoices(
  wanted: readonly Wanted[],
  dots: readonly Box[],
  line: Line | undefined,
  bounds: Box,
  measure: Measure,
): NamePlace[][] {
  const rings = wanted.map(({ ring }) => around(ring.x, ring.y, RING + 2));
  return wanted.map((name, i) => {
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
        ({ box }) => within(box, bounds) && !rings.some((ring, j) => j !== i && hits(box, ring)),
      )
      .sort((a, b) => a.covers - b.covers || a.crossed - b.crossed);
  });
}

// A choice for every name with no two on each other. A name that finds none sends the ones before it back to their
// next one. Returns the first name that never found room.
function fitNames(
  wanted: readonly Wanted[],
  choices: readonly NamePlace[][],
): { places: NamePlace[] } | { noRoom: string } {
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
  const choices = nameChoices(wanted, marks, line, bounds, measure);
  let word: Placed | undefined;
  let named: ReturnType<typeof fitNames> = fitNames(wanted, choices);
  if (line) {
    const falls = fitted.y2 < fitted.y1;
    const places = trendWordPlaces(
      line,
      falls,
      wide,
      { ...bounds, right: width - 8 },
      wanted.map(({ ring }) => ring),
      marks,
      measure(TREND, SIZE.name, 600),
    );
    if (wanted.length === 0) {
      // Without a name to be taken for, the word is drawn even where no place is good.
      word = places[0] ?? endPlace(line, falls, wide);
    } else {
      // With a trend, the word must have a place, and the named dots' rings can take them all.
      if (places.length === 0) return { refused: noRoomFor(wanted[0]!.label) };
      // The word takes its best place that leaves every name one, with all the room it should have if any place has.
      // Many places leave the names the same choices, so each set of choices is tried once. Where the names don't fit
      // without the word, none is tried.
      if (!('noRoom' in named)) {
        const tried = new Set<string>();
        let first: ReturnType<typeof fitNames> | undefined;
        const wanting = ROOMS.flatMap((room) =>
          places
            .filter((place) => place.toRing > place.off + room)
            .map((place) => ({ place, room })),
        );
        for (const { place, room } of wanting) {
          const open = choices.map((of) => of.filter((name) => clearOfName(place, name, room)));
          const key = choices
            .flatMap((of, i) => of.map((name) => Number(open[i]!.includes(name))))
            .join('');
          if (tried.has(key)) continue;
          tried.add(key);
          const next = fitNames(wanted, open);
          first ??= next;
          if ('noRoom' in next) continue;
          first = next;
          word = place;
          break;
        }
        named = first!;
      }
    }
  }
  if ('noRoom' in named) return { refused: noRoomFor(named.noRoom) };
  const trend =
    line && word ? { line, word: { x: word.x, y: word.y, anchor: word.anchor } } : undefined;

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
