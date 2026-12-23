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

// The place of each arrow's label (undefined for an arrow with none). A label is never on a card or a group title, on
// another label or on an arrow head. Of the places that are allowed, the one on the fewest other arrows wins, then the
// one beside its own line before the one on it, then the longest stretch. When no place is allowed the diagram cannot be
// labelled, and it says which arrow.
export function placeLabels(
  routes: Point[][],
  widths: (number | undefined)[],
  obstacles: Rect[],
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
  const placed: (Rect | undefined)[] = routes.map(() => undefined);
  // The longest labels first: they have the fewest places to go.
  const order = routes
    .map((_, i) => i)
    .filter((i) => widths[i] !== undefined)
    .sort((a, b) => widths[b]! - widths[a]! || a - b);
  for (const i of order) {
    const options = candidatesOf(routes[i]!, widths[i]!)
      .filter(({ rect }) => {
        const wide = grow(rect, CLEAR);
        return (
          !obstacles.some((o) => meets(wide, o)) &&
          !heads.some((h) => meets(wide, h)) &&
          !placed.some((other) => other !== undefined && meets(wide, grow(other, CLEAR)))
        );
      })
      .map((c) => ({
        ...c,
        crossings: routes.reduce(
          (sum, route, r) =>
            sum + (r === i ? 0 : segmentsOf(route).filter((s) => crosses(c.rect, s)).length),
          0,
        ),
      }))
      .sort((a, b) => a.crossings - b.crossings || a.rank - b.rank || b.length - a.length);
    const best = options[0];
    if (best === undefined) throw new Error(`there is no room for the label of arrow ${i + 1}`);
    placed[i] = best.rect;
  }
  return placed;
}
