// Where a grid's ideas and a picture's pins are drawn, and what is said of a grid's idea (SW-12 K2).
import type { GridAnswers, PinAnswers } from '../types';

// Shares of the drawing's width and height, from its left and top edges.
export type Place = { left: number; top: number };

// One place for each grid item or dot of pins, in their order, or null for an idea nobody placed. Both are stored as
// 0 to 1000 with x from the left; a grid's y runs up from the bottom and a pin's down from the top.
export function placesOf(answers: GridAnswers | PinAnswers): (Place | null)[] {
  if (answers.kind === 'pin')
    return answers.dots.map(([x, y]) => ({ left: x / 1000, top: y / 1000 }));
  return answers.items.map(({ x, y }) =>
    x === null || y === null ? null : { left: x / 1000, top: 1 - y / 1000 },
  );
}

const whole = new Intl.NumberFormat('en', { maximumFractionDigits: 0 });

// The words for one axis, as the grid slide says them, with a plain word where that end has no label.
function endOf(value: number, ends: [string, string], plain: [string, string]): string {
  return `${whole.format(value / 10)} of 100 from ${ends[0] || plain[0]} to ${ends[1] || plain[1]}`;
}

// Such as "88 of 100 from Low effort to High effort, 12 of 100 from Small payoff to Big payoff".
export function placeWords(
  { x, y }: GridAnswers['items'][number],
  axes: Pick<GridAnswers, 'x' | 'y'>,
): string {
  if (x === null || y === null) return 'not placed';
  return `${endOf(x, axes.x, ['left', 'right'])}, ${endOf(y, axes.y, ['bottom', 'top'])}`;
}

export type Point = { x: number; y: number };

// In px: between two numbered dots, from a dot's edge to the middle of a true spot, from a dot to the frame, and how
// finely a free place is looked for.
const GAP = 4;
const CLEAR = 5;
const EDGE = 2;
const STEP = 3;

const apart = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

// The free place nearest to a spot, or null where there is none.
function freeFor(spot: Point, from: Point, to: Point, free: (at: Point) => boolean): Point | null {
  let best: Point | null = null;
  for (let x = from.x; x <= to.x; x += STEP) {
    for (let y = from.y; y <= to.y; y += STEP) {
      const at = { x, y };
      if ((best === null || apart(at, spot) < apart(best, spot)) && free(at)) best = at;
    }
  }
  return best;
}

// The numbered dots of a grid, each `disc` px across, in a frame of that size. A dot with room stays on its true
// spot. Ideas that are too close for that each get the nearest place where the dot covers no other dot and none of
// their true spots, so that every number and every spot can be seen. A frame with no room for that is made taller.
export function layDiscs(
  places: (Place | null)[],
  disc: number,
  width: number,
  height: number,
): { height: number; spots: (Point | null)[]; discs: (Point | null)[] } {
  const inset = disc / 2 + EDGE;
  const from = { x: Math.min(inset, width / 2), y: inset };
  for (let tall = height; ; tall += disc) {
    const to = { x: Math.max(from.x, width - inset), y: Math.max(from.y, tall - inset) };
    const spots = places.map(
      (place) =>
        place && {
          x: from.x + place.left * (to.x - from.x),
          y: from.y + place.top * (to.y - from.y),
        },
    );
    const crowded = spots.map(
      (spot, i) =>
        spot !== null &&
        spots.some((other, j) => j !== i && other !== null && apart(spot, other) < disc + GAP),
    );
    const discs = spots.map((spot, i) => (crowded[i] ? null : spot));
    const free = (at: Point) =>
      discs.every((other) => other === null || apart(at, other) >= disc + GAP) &&
      spots.every((spot, i) => !crowded[i] || apart(at, spot!) >= disc / 2 + CLEAR);
    const placed = spots.every((spot, i) => {
      if (!crowded[i]) return true;
      discs[i] = freeFor(spot!, from, to, free);
      return discs[i] !== null;
    });
    if (placed) return { height: tall, spots, discs };
  }
}
