export type Point = { x: number; y: number };

const GAP = 4;
const ROUNDS = 400;

// Where the numbered dots sit: each as close as it can to the point it names, whole inside the box, and no two touching
// (their centres at least a diameter and a gap apart), so every number can be read. Points are the centres in px.
// Deterministic: two dots on one point are moved apart along different directions, by their order.
export function spreadDots(
  points: readonly Point[],
  box: { width: number; height: number },
  radius: number,
): Point[] {
  const keep = (value: number, size: number) =>
    Math.min(Math.max(value, radius), Math.max(radius, size - radius));
  const placed = points.map((p) => ({ x: keep(p.x, box.width), y: keep(p.y, box.height) }));
  const apart = 2 * radius + GAP;
  for (let round = 0; round < ROUNDS; round += 1) {
    let moved = false;
    for (let i = 0; i < placed.length; i += 1) {
      for (let j = i + 1; j < placed.length; j += 1) {
        const a = placed[i]!;
        const b = placed[j]!;
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let distance = Math.hypot(dx, dy);
        if (distance >= apart - 0.01) continue;
        if (distance < 0.01) {
          const angle = ((j * 2 + 1) * Math.PI) / (placed.length + 1);
          dx = Math.cos(angle);
          dy = Math.sin(angle);
          distance = 1;
        }
        const push = (apart - distance) / 2 + 0.01;
        const ux = dx / distance;
        const uy = dy / distance;
        a.x = keep(a.x - ux * push, box.width);
        a.y = keep(a.y - uy * push, box.height);
        b.x = keep(b.x + ux * push, box.width);
        b.y = keep(b.y + uy * push, box.height);
        moved = true;
      }
    }
    if (!moved) break;
  }
  return placed;
}
