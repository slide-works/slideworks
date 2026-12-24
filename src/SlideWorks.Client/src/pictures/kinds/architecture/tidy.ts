import type { Point, Rect } from './types';

// A short step sideways in a route that otherwise runs straight, at most this long, is a jog to take out.
const JOG = 14;
// How far from a card's corner and from another arrow's end on the same card an end may be moved: the corner's radius and
// the head's half width, and the head's own height with a little air.
const CORNER = 22;
const APART = 20;

const same = (a: Point, b: Point) => a.x === b.x && a.y === b.y;

// A route without repeated points and without a point in the middle of a straight run.
export function simplified(points: Point[]): Point[] {
  const route = points.filter((p, i) => i === 0 || !same(p, points[i - 1]!));
  return route.filter((p, i) => {
    if (i === 0 || i === route.length - 1) return true;
    const a = route[i - 1]!;
    const b = route[i + 1]!;
    return !((a.x === p.x && p.x === b.x) || (a.y === p.y && p.y === b.y));
  });
}

// Takes the small step out of a route's first stretch: elkjs spreads the arrows on a card's side evenly, so the two cards
// of an arrow often differ by a few pixels and the route jogs in between. The route's start slides along its card's edge
// to the line of the long run. It never leaves the card's edge (a corner's width is kept), and never comes closer than
// APART to another arrow's end on that card, or the arrow stays as elkjs drew it.
function straightenStart(route: Point[], card: Rect, others: Point[]): Point[] {
  const [p0, p1, p2, p3] = route;
  if (
    route.length < 4 ||
    p0 === undefined ||
    p1 === undefined ||
    p2 === undefined ||
    p3 === undefined
  )
    return route;
  const horizontalStub = p0.y === p1.y && p0.x !== p1.x;
  const verticalStub = p0.x === p1.x && p0.y !== p1.y;
  if (horizontalStub && p2.x === p1.x && p3.y === p2.y) {
    const step = Math.abs(p2.y - p1.y);
    if (step === 0 || step > JOG) return route;
    if (p2.y < card.y + CORNER || p2.y > card.y + card.height - CORNER) return route;
    if (others.some((o) => o.x === p0.x && Math.abs(o.y - p2.y) < APART)) return route;
    return [{ x: p0.x, y: p2.y }, { x: p1.x, y: p2.y }, ...route.slice(2)];
  }
  if (verticalStub && p2.y === p1.y && p3.x === p2.x) {
    const step = Math.abs(p2.x - p1.x);
    if (step === 0 || step > JOG) return route;
    if (p2.x < card.x + CORNER || p2.x > card.x + card.width - CORNER) return route;
    if (others.some((o) => o.y === p0.y && Math.abs(o.x - p2.x) < APART)) return route;
    return [{ x: p2.x, y: p0.y }, { x: p2.x, y: p1.y }, ...route.slice(2)];
  }
  return route;
}

const gapBetween = (a: Rect, b: Rect) =>
  Math.hypot(
    Math.max(0, a.x - (b.x + b.width), b.x - (a.x + a.width)),
    Math.max(0, a.y - (b.y + b.height), b.y - (a.y + a.height)),
  );
const boxOf = (a: Point, b: Point): Rect => ({
  x: Math.min(a.x, b.x),
  y: Math.min(a.y, b.y),
  width: Math.abs(b.x - a.x),
  height: Math.abs(b.y - a.y),
});
// Room a moved stretch must keep from another arrow and from a card.
const KEEP = 8;

// A step of at most JOG in the middle of a route, between two stretches that run the same way: one of the two stretches
// slides onto the line of the other, when nothing is in the way of its new place.
function flattened(route: Point[], others: Point[][], cards: Rect[]): Point[] {
  for (let i = 1; i + 2 < route.length; i += 1) {
    const [a, b, c, d] = [route[i - 1]!, route[i]!, route[i + 1]!, route[i + 2]!];
    const step = Math.hypot(c.x - b.x, c.y - b.y);
    if (step === 0 || step > JOG) continue;
    const horizontalStep = b.y === c.y;
    const parallel = horizontalStep ? a.x === b.x && c.x === d.x : a.y === b.y && c.y === d.y;
    if (!parallel) continue;
    // Option 1: the stretch after the step slides onto the stretch before it. Option 2: the other way round.
    const tries = [
      slide(route, i + 1, i + 2, b, horizontalStep),
      slide(route, i - 1, i, c, horizontalStep),
    ];
    for (const next of tries) {
      if (next.length === 0) continue;
      const moved = next
        .slice(1)
        .flatMap((p, k) =>
          next[k] !== route[k] || p !== route[k + 1] ? [boxOf(next[k]!, p)] : [],
        );
      const clear = moved.every(
        (m) =>
          others.every((o) => o.slice(1).every((p, k) => gapBetween(m, boxOf(o[k]!, p)) >= KEEP)) &&
          cards.every((r) => gapBetween(m, r) >= 2),
      );
      if (clear) return next;
    }
  }
  return route;
}

// The route with the points `from` and `to` moved so that stretch lies on the line of `target`, across the step.
function slide(
  route: Point[],
  from: number,
  to: number,
  target: Point,
  horizontalStep: boolean,
): Point[] {
  const p = route[from]!;
  const q = route[to]!;
  if (from < 1 || to > route.length - 2) return [];
  const moveP: Point = horizontalStep ? { x: target.x, y: p.y } : { x: p.x, y: target.y };
  const moveQ: Point = horizontalStep ? { x: target.x, y: q.y } : { x: q.x, y: target.y };
  const out = route.map((r, k) => (k === from ? moveP : k === to ? moveQ : r));
  return out;
}

// A stretch that runs nearly straight but off by a pixel or two (elkjs rounds the two ends of a stretch apart where an
// arrow meets a group's border): the points after it that share its end's coordinate move onto its start's, or, when those
// reach the route's end on a card, the points before it onto its end's. A route whose both ends would move is left.
function levelled(route: Point[]): Point[] {
  for (let k = 0; k + 1 < route.length; k += 1) {
    const a = route[k]!;
    const b = route[k + 1]!;
    const dx = Math.abs(b.x - a.x);
    const dy = Math.abs(b.y - a.y);
    const vertical = dx > 0 && dx <= 2 && dy > 2;
    const horizontal = dy > 0 && dy <= 2 && dx > 2;
    if (!vertical && !horizontal) continue;
    const key = vertical ? 'x' : 'y';
    let after = k + 1;
    while (after + 1 < route.length && route[after + 1]![key] === b[key]) after += 1;
    if (after < route.length - 1)
      return route.map((p, i) => (i >= k + 1 && i <= after ? { ...p, [key]: a[key] } : p));
    let before = k;
    while (before - 1 >= 0 && route[before - 1]![key] === a[key]) before -= 1;
    if (before > 0)
      return route.map((p, i) => (i >= before && i <= k ? { ...p, [key]: b[key] } : p));
  }
  return route;
}

// The routes with the small jogs next to a card and in the middle taken out. `cards[i]` is the pair of cards arrow i
// joins, from first; `all` is every card.
export function straightened(
  routes: Point[][],
  cards: { from: Rect; to: Rect }[],
  all: Rect[] = [],
): Point[][] {
  const out = routes.map((r) => simplified(levelled(simplified(r))));
  const ends = () => out.flatMap((r) => [r[0]!, r[r.length - 1]!]);
  // Each step can leave another to take: an end slid along its card leaves a step in the middle, and a lane slid leaves a
  // step at an end.
  for (let round = 0; round < 4; round += 1) {
    let changed = false;
    out.forEach((route, i) => {
      const mine = [route[0]!, route[route.length - 1]!];
      const others = ends().filter((p) => !mine.includes(p));
      const start = straightenStart(route, cards[i]!.from, others);
      const back = straightenStart([...start].reverse(), cards[i]!.to, others);
      const flat = flattened(
        [...back].reverse(),
        out.filter((_, k) => k !== i),
        all,
      );
      const next = simplified(flat);
      if (
        next.length !== route.length ||
        next.some((p, k) => p.x !== route[k]!.x || p.y !== route[k]!.y)
      ) {
        out[i] = next;
        changed = true;
      }
    });
    if (!changed) break;
  }
  return out;
}
