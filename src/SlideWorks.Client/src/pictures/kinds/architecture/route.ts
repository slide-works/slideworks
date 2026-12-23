import type { Point } from './types';

const RADIUS = 16;
const HEAD_LENGTH = 13;
const HEAD_HALF = 8;

// An orthogonal route as an SVG path with rounded corners: a corner is cut `radius` short on both sides and bent with a
// quadratic curve, never further than half of either side.
export function roundedPath(points: Point[], radius = RADIUS): string {
  const route = points.filter(
    (p, i) => i === 0 || p.x !== points[i - 1]!.x || p.y !== points[i - 1]!.y,
  );
  return route
    .map((p, i) => {
      if (i === 0) return `M${p.x} ${p.y}`;
      if (i === route.length - 1) return `L${p.x} ${p.y}`;
      const a = route[i - 1]!;
      const b = route[i + 1]!;
      const dist = (q: Point) => Math.hypot(q.x - p.x, q.y - p.y);
      const k = Math.min(radius, dist(a) / 2, dist(b) / 2);
      const towards = (q: Point): Point => ({
        x: p.x + ((q.x - p.x) * k) / (dist(q) || 1),
        y: p.y + ((q.y - p.y) * k) / (dist(q) || 1),
      });
      const s = towards(a);
      const e = towards(b);
      return `L${s.x} ${s.y}Q${p.x} ${p.y} ${e.x} ${e.y}`;
    })
    .join('');
}

// The open arrow head at the route's end: its tip is the end point, on the card's edge, and it points along the last
// segment.
export function headPath(points: Point[]): string {
  const tip = points[points.length - 1]!;
  let before = points[points.length - 2]!;
  for (let i = points.length - 2; i >= 0; i -= 1) {
    before = points[i]!;
    if (before.x !== tip.x || before.y !== tip.y) break;
  }
  const length = Math.hypot(tip.x - before.x, tip.y - before.y) || 1;
  const ux = (tip.x - before.x) / length;
  const uy = (tip.y - before.y) / length;
  const bx = tip.x - ux * HEAD_LENGTH;
  const by = tip.y - uy * HEAD_LENGTH;
  return `M${bx - uy * HEAD_HALF} ${by + ux * HEAD_HALF}L${tip.x} ${tip.y}L${bx + uy * HEAD_HALF} ${by - ux * HEAD_HALF}`;
}
