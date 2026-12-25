import { describe, expect, it } from 'vitest';
import { across, curvePath, HEIGHT, WIDTH } from './curve';

type Point = { x: number; y: number };

// Points along every piece of a path, with `height` measured up from the axis.
function sample(path: string) {
  const numbers = path.match(/-?\d+(\.\d+)?/g)!.map(Number);
  const points: Point[] = [];
  for (let i = 0; i < numbers.length; i += 2) points.push({ x: numbers[i], y: numbers[i + 1] });
  const pieces: { x: number; height: number }[][] = [];
  for (let i = 0; i + 3 < points.length; i += 3) {
    const [a, b, c, d] = points.slice(i, i + 4);
    pieces.push(
      Array.from({ length: 51 }, (_, n) => {
        const t = n / 50;
        const mix = (key: 'x' | 'y') =>
          (1 - t) ** 3 * a[key] +
          3 * (1 - t) ** 2 * t * b[key] +
          3 * (1 - t) * t ** 2 * c[key] +
          t ** 3 * d[key];
        // Rounded, since mixing equal numbers can miss them by a rounding error.
        const round = (value: number) => Math.round(value * 1e6) / 1e6 + 0; // + 0 turns -0 into 0
        return { x: round(mix('x')), height: round(HEIGHT - mix('y')) };
      }),
    );
  }
  return pieces;
}

describe('curve', () => {
  it('curve_WhenOneStepHasEveryAnswer_ShouldStayOnTheLineElsewhere', () => {
    const pieces = sample(curvePath([0, 0, 38, 0, 0]));

    expect(pieces).toHaveLength(6);
    const heights = pieces.map((piece) => Math.max(...piece.map((point) => point.height)));
    expect(heights).toEqual([0, 0, HEIGHT, HEIGHT, 0, 0]);
    expect(Math.min(...pieces.flat().map((point) => point.height))).toBe(0);
  });

  it('curve_WithAnyCounts_ShouldStayBetweenThePointsItJoins', () => {
    for (const counts of [
      [1, 3, 8, 16, 10],
      [9, 0, 0, 0, 9],
      [0, 1, 40, 41, 41, 2, 0, 7, 1, 30],
    ]) {
      const highest = Math.max(...counts);
      const ends = [0, ...counts.map((count) => (count / highest) * HEIGHT), 0];
      sample(curvePath(counts)).forEach((piece, i) => {
        for (const point of piece) {
          expect(point.height).toBeGreaterThanOrEqual(Math.min(ends[i], ends[i + 1]) - 0.01);
          expect(point.height).toBeLessThanOrEqual(Math.max(ends[i], ends[i + 1]) + 0.01);
        }
      });
    }
  });

  it('curve_WhenThereAreSeveralSteps_ShouldPassThroughEachAtItsShareOfTheHighest', () => {
    const pieces = sample(curvePath([4, 2, 1]));

    const joins = pieces.slice(0, -1).map((piece) => piece.at(-1)!);
    expect(joins.map((point) => point.x)).toEqual([across(0), across(0.5), across(1)]);
    expect(joins.map((point) => point.height)).toEqual([HEIGHT, HEIGHT / 2, HEIGHT / 4]);
    expect(pieces.at(-1)!.at(-1)).toEqual({ x: WIDTH, height: 0 });
  });

  it('curve_WhenNobodyRatedTheStatement_ShouldBeFlat', () => {
    const heights = sample(curvePath([0, 0, 0]))
      .flat()
      .map((point) => point.height);

    expect(heights.length).toBeGreaterThan(0);
    expect(Math.max(...heights)).toBe(0);
  });
});
