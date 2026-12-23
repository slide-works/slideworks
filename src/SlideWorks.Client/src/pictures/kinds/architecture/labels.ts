import type { Point, Rect } from './types';

const LABEL_HEIGHT = 34;
// How far a label keeps from a card, from another label and from an arrow head, and how much of a route's ends it leaves
// alone (the corner's curve and the head).
const CLEAR = 6;
const HEAD_ZONE = 22;
const ENDS = 14;
const BESIDE = 5;
// A label that cannot sit right beside its line is tried a little further from it, still next to it.
const FURTHER = 30;
// Where along a segment a label is tried, as a share of the room it has to slide in.
const SPOTS = [0.5, 0.3, 0.7, 0.15, 0.85];
// How close a label may come to another arrow's line, and how much nearer to its own line than to any other it must be,
// so it reads as its own arrow's label.
const OTHER_CLEAR = 8;
const OTHER_MARGIN = 6;
// How far a label keeps from a group frame's border: it is wholly inside a frame or wholly outside.
const FRAME_CLEAR = 4;

type Segment = { from: Point; to: Point; length: number; horizontal: boolean };

const segmentsOf = (points: Point[]): Segment[] =>
  points.slice(1).flatMap((to, i) => {
    const from = points[i]!;
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    return length === 0 ? [] : [{ from, to, length, horizontal: Math.abs(to.y - from.y) < 0.5 }];
  });

const grow = (r: Rect, by: number): Rect => ({
  x: r.x - by,
  y: r.y - by,
  width: r.width + by * 2,
  height: r.height + by * 2,
});
const meets = (a: Rect, b: Rect) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const crosses = (rect: Rect, s: Segment) =>
  meets(rect, {
    x: Math.min(s.from.x, s.to.x),
    y: Math.min(s.from.y, s.to.y),
    width: Math.abs(s.to.x - s.from.x),
    height: Math.abs(s.to.y - s.from.y),
  });

type Candidate = { rect: Rect; rank: number; length: number };

// Where an arrow's label may go: beside a straight stretch of its route (above a horizontal one, to the right of a
// vertical one, then the other side), or on the line as a last choice. Keeps clear of the route's ends.
function candidatesOf(points: Point[], width: number): Candidate[] {
  const out: Candidate[] = [];
  for (const s of segmentsOf(points)) {
    const along = s.horizontal ? width : LABEL_HEIGHT;
    const room = s.length - along - ENDS * 2;
    if (room < 0) continue;
    for (const spot of SPOTS) {
      const mid = ENDS + along / 2 + room * spot;
      const unit = { x: (s.to.x - s.from.x) / s.length, y: (s.to.y - s.from.y) / s.length };
      const at = { x: s.from.x + unit.x * mid, y: s.from.y + unit.y * mid };
      const half = s.horizontal ? LABEL_HEIGHT / 2 : width / 2;
      const offsets = [
        BESIDE + half,
        -(BESIDE + half),
        0,
        BESIDE + half + FURTHER,
        -(BESIDE + half + FURTHER),
      ];
      const sides = offsets.map((offset) =>
        s.horizontal ? { dx: 0, dy: offset } : { dx: offset, dy: 0 },
      );
      sides.forEach((side, rank) =>
        out.push({
          rect: {
            x: at.x + side.dx - width / 2,
            y: at.y + side.dy - LABEL_HEIGHT / 2,
            width,
            height: LABEL_HEIGHT,
          },
          rank,
          length: s.length,
        }),
      );
    }
  }
  return out;
}

const gap = (a: Rect, b: Rect) =>
  Math.hypot(
    Math.max(0, a.x - (b.x + b.width), b.x - (a.x + a.width)),
    Math.max(0, a.y - (b.y + b.height), b.y - (a.y + a.height)),
  );
const boxOf = (s: Segment): Rect => ({
  x: Math.min(s.from.x, s.to.x),
  y: Math.min(s.from.y, s.to.y),
  width: Math.abs(s.to.x - s.from.x),
  height: Math.abs(s.to.y - s.from.y),
});
// How far a rectangle is from a route (0 when they touch).
const distanceTo = (rect: Rect, route: Point[]) =>
  Math.min(...segmentsOf(route).map((s) => gap(rect, boxOf(s))), Infinity);
const onBorder = (label: Rect, frame: Rect) => {
  const wide = grow(label, FRAME_CLEAR);
  const touches = meets(wide, frame);
  const inside =
    wide.x >= frame.x &&
    wide.y >= frame.y &&
    wide.x + wide.width <= frame.x + frame.width &&
    wide.y + wide.height <= frame.y + frame.height;
  return touches && !inside;
};

// Thrown when an arrow's label has no place; says which arrow.
export class NoRoomForLabel extends Error {
  constructor(readonly index: number) {
    super(`there is no room for the label of arrow ${index}`);
  }
}

// The place of each arrow's label (undefined for an arrow with none). A label is never on a card or a group title, on
// another label or on an arrow head, never on or closer to another arrow than to its own, and wholly inside or wholly
// outside every group frame. Of the places that are allowed, the one on the fewest other arrows wins, then the one beside
// its own line before the one on it, then the longest stretch. When none of ours is allowed, the place the layout engine
// reserved for the label is tried under the same rules, and only then is the diagram refused.
export function placeLabels(
  routes: Point[][],
  widths: (number | undefined)[],
  obstacles: Rect[],
  frames: Rect[] = [],
  reserved: (Rect | undefined)[] = [],
): (Rect | undefined)[] {
  const heads = routes.map((r) => {
    const tip = r[r.length - 1]!;
    return {
      x: tip.x - HEAD_ZONE,
      y: tip.y - HEAD_ZONE,
      width: HEAD_ZONE * 2,
      height: HEAD_ZONE * 2,
    };
  });
  const allowed = (i: number, rect: Rect) => {
    const wide = grow(rect, CLEAR);
    if (
      obstacles.some((o) => meets(wide, o)) ||
      heads.some((h) => meets(wide, h)) ||
      frames.some((f) => onBorder(rect, f))
    )
      return false;
    const own = distanceTo(rect, routes[i]!);
    return routes.every((route, r) => {
      if (r === i) return true;
      const other = distanceTo(rect, route);
      return other >= OTHER_CLEAR && other >= own + OTHER_MARGIN;
    });
  };
  // Every arrow's places, best first; the place the layout engine reserved comes last.
  const options = routes.map((route, i) => {
    if (widths[i] === undefined) return [];
    const ours = candidatesOf(route, widths[i]!)
      .filter(({ rect }) => allowed(i, rect))
      .map((c) => ({
        rect: c.rect,
        length: c.length,
        rank: c.rank,
        crossings: routes.reduce(
          (sum, other, r) =>
            sum + (r === i ? 0 : segmentsOf(other).filter((s) => crosses(c.rect, s)).length),
          0,
        ),
      }))
      .sort((a, b) => a.crossings - b.crossings || a.rank - b.rank || b.length - a.length)
      .map((c) => c.rect);
    const theirs = reserved[i];
    return theirs !== undefined && allowed(i, theirs) ? [...ours, theirs] : ours;
  });
  // The arrow with the fewest places first: it has the least choice. Then each takes its best place that is clear of the
  // labels already placed; when one has none, the one before it moves on to its next place.
  const order = routes
    .map((_, i) => i)
    .filter((i) => widths[i] !== undefined)
    .sort((a, b) => options[a]!.length - options[b]!.length || widths[b]! - widths[a]! || a - b);
  const placed: (Rect | undefined)[] = routes.map(() => undefined);
  let budget = 20000;
  // The arrow named when no place is found: one that has no place of its own, else the one the search got stuck on.
  let stuck = order.find((i) => options[i]!.length === 0) ?? order[0] ?? 0;
  const empty = order.some((i) => options[i]!.length === 0);
  const search = (at: number): boolean => {
    if (at === order.length) return true;
    const i = order[at]!;
    for (const rect of options[i]!) {
      budget -= 1;
      if (budget < 0) return false;
      const wide = grow(rect, CLEAR);
      if (placed.some((other) => other !== undefined && meets(wide, grow(other, CLEAR)))) continue;
      placed[i] = rect;
      if (search(at + 1)) return true;
      placed[i] = undefined;
    }
    if (!empty && at >= order.indexOf(stuck)) stuck = i;
    return false;
  };
  if (!search(0)) throw new NoRoomForLabel(stuck);
  return placed;
}
