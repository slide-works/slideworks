import type { Point } from './dots';

// Spec support: the dots' own rules, as questions about a placement, and a seeded stream of random notes.
export const RADIUS = 20;
export const APART = 2 * RADIUS + 4;

export type Shape = { width: number; height: number };

// Drawn screenshot sizes in px: the sample in the image slot, a crop, a small crop, a strip, a tall one, a square, a
// narrow one and one too small for much.
export const SHAPES: Shape[] = [
  { width: 758, height: 474 },
  { width: 320, height: 150 },
  { width: 200, height: 125 },
  { width: 800, height: 100 },
  { width: 300, height: 500 },
  { width: 400, height: 400 },
  { width: 120, height: 600 },
  { width: 90, height: 90 },
  { width: 60, height: 300 },
];

// A small seeded generator (mulberry32), so a failure can be run again.
export function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type Case = { points: Point[]; box: Shape };

// 1 to 5 notes on a screenshot of one of the shapes. Half of the cases crowd the notes round one place, some on exactly
// one place, since that is where the dots get in each other's way.
export function randomCase(next: () => number): Case {
  const box = SHAPES[Math.floor(next() * SHAPES.length)]!;
  const count = 1 + Math.floor(next() * 5);
  const crowded = next() < 0.5;
  const centre = { x: next() * box.width, y: next() * box.height };
  const reach = [0, 6, 20, 40][Math.floor(next() * 4)]!;
  const points = Array.from({ length: count }, () =>
    crowded
      ? {
          x: Math.min(Math.max(centre.x + (next() - 0.5) * 2 * reach, 0), box.width),
          y: Math.min(Math.max(centre.y + (next() - 0.5) * 2 * reach, 0), box.height),
        }
      : { x: next() * box.width, y: next() * box.height },
  );
  return { points, box };
}

const clamp = (value: number, size: number) => Math.min(Math.max(value, RADIUS), size - RADIUS);

export const place = (points: readonly Point[], box: Shape) =>
  points.map((p) => ({ x: clamp(p.x, box.width), y: clamp(p.y, box.height) }));

// What is wrong with a placement, in words, or nothing.
export function faults(
  points: readonly Point[],
  box: Shape,
  placed: readonly Point[],
  groups: readonly (readonly number[])[],
): string[] {
  const found: string[] = [];
  const wanted = place(points, box);
  placed.forEach((p, i) => {
    if (p.x < RADIUS - 0.01 || p.x > box.width - RADIUS + 0.01)
      found.push(`dot ${i + 1} sticks out sideways`);
    if (p.y < RADIUS - 0.01 || p.y > box.height - RADIUS + 0.01)
      found.push(`dot ${i + 1} sticks out up or down`);
  });
  for (let i = 0; i < placed.length; i += 1)
    for (let j = i + 1; j < placed.length; j += 1) {
      const gap = Math.hypot(placed[i]!.x - placed[j]!.x, placed[i]!.y - placed[j]!.y);
      if (gap < APART - 0.01)
        found.push(`dots ${i + 1} and ${j + 1} are ${gap.toFixed(1)} px apart`);
    }
  for (const crowd of groups.filter((g) => g.length > 1)) {
    // A crowd keeps the order of its notes along the way it mostly lies: left to right, or top to bottom.
    const spreadOf = (axis: 'x' | 'y') =>
      Math.max(...crowd.map((i) => wanted[i]![axis])) -
      Math.min(...crowd.map((i) => wanted[i]![axis]));
    const [along, other] =
      spreadOf('x') >= spreadOf('y') ? (['x', 'y'] as const) : (['y', 'x'] as const);
    const order = [...crowd].sort(
      (a, b) =>
        wanted[a]![along] - wanted[b]![along] || wanted[a]![other] - wanted[b]![other] || a - b,
    );
    for (let k = 1; k < order.length; k += 1)
      if (placed[order[k]!]![along] < placed[order[k - 1]!]![along] - 0.01)
        found.push(
          `dots ${order[k - 1]! + 1} and ${order[k]! + 1} change places ${along === 'x' ? 'across' : 'down'}`,
        );
  }
  return found;
}

// Whether the dots can be laid in rows and columns a dot and a gap apart inside the box: a placement exists, so a
// refusal is not allowed.
export function hasRoom(count: number, box: Shape): boolean {
  const columns = Math.floor((box.width - 2 * RADIUS) / APART) + 1;
  const rows = Math.floor((box.height - 2 * RADIUS) / APART) + 1;
  return box.width >= 2 * RADIUS && box.height >= 2 * RADIUS && columns * rows >= count;
}
