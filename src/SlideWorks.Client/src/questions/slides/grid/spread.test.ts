// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { discsOf, DISC_GAP, INSET, PLOT, spotOf } from './geometry';
import { spread, type Spot } from './spread';

const bounds = { minX: 0, maxX: 936, minY: 0, maxY: 356 };

const nearest = (places: Spot[]) =>
  Math.min(
    ...places.flatMap((a, i) => places.slice(i + 1).map((b) => Math.hypot(a.x - b.x, a.y - b.y))),
  );

const insideAll = (places: Spot[]) =>
  places.every(
    ({ x, y }) => x >= bounds.minX && x <= bounds.maxX && y >= bounds.minY && y <= bounds.maxY,
  );

const together = (count: number, spot: Spot) => Array.from({ length: count }, () => ({ ...spot }));

describe('spread', () => {
  it('spread_WhenThreeShareASpot_ShouldSeparateThemTheSameWayEachTime', () => {
    const spot = { x: 450, y: 200 };

    const places = spread(together(3, spot), 64, bounds);

    expect(spread(together(3, spot), 64, bounds)).toEqual(places);
    expect(nearest(places)).toBeGreaterThanOrEqual(64);
    // The least that works is a triangle of side 64 around the spot: each corner 64 / √3 from it.
    for (const place of places) {
      expect(Math.hypot(place.x - spot.x, place.y - spot.y)).toBeCloseTo(64 / Math.sqrt(3), 0);
    }
  });

  it('spread_WhenDiscsAreApart_ShouldLeaveEachOnItsSpot', () => {
    const spots = [
      { x: 0, y: 0 },
      { x: 64, y: 0 },
      { x: 500, y: 300 },
    ];

    expect(spread(spots, 64, bounds)).toEqual(spots);
  });

  it('spread_WhenTwoOverlapALittle_ShouldMoveEachByHalfTheOverlap', () => {
    const places = spread(
      [
        { x: 400, y: 200 },
        { x: 450, y: 200 },
      ],
      64,
      bounds,
    );

    expect(places[0].x).toBeCloseTo(392.75, 2);
    expect(places[1].x).toBeCloseTo(457.25, 2);
    expect(places.map(({ y }) => y)).toEqual([200, 200]);
  });

  it.each([
    ['eight on one spot', together(8, { x: 450, y: 200 })],
    ['three in a corner', together(3, { x: 0, y: 0 })],
    ['eight in the far corner', together(8, { x: 936, y: 356 })],
    ['eight on an edge', together(8, { x: 450, y: 356 })],
    [
      'eight in a line too short for them',
      [0, 1, 2, 3, 4, 5, 6, 7].map((i) => ({ x: 450, y: i * 5 })),
    ],
    ['eight down one side', [0, 1, 2, 3, 4, 5, 6, 7].map((i) => ({ x: 936, y: 200 + i * 9 }))],
    [
      'two clusters that meet',
      [...together(4, { x: 20, y: 20 }), ...together(4, { x: 60, y: 30 })],
    ],
  ])('spread_WhenDiscsCrowd_ShouldKeepThemApartAndInside (%s)', (_, spots) => {
    const places = spread(spots, 64, bounds);

    expect(places).toHaveLength(spots.length);
    expect(nearest(places)).toBeGreaterThanOrEqual(64);
    expect(insideAll(places)).toBe(true);
  });

  it('spread_WhenManyCrowdsAreTried_ShouldNeverLeaveAnOverlap', () => {
    // A fixed sequence, so a failure repeats: eight spots in an area from a point to the whole grid.
    let seed = 7;
    const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    for (let run = 0; run < 3000; run++) {
      const size = [0, 3, 40, 120, 900][run % 5];
      const corner = { x: next() * 936, y: next() * 356 };
      const edge = run % 2 === 0;
      const spots = Array.from({ length: 2 + (run % 7) }, () => ({
        x: Math.min(936, (edge ? Math.round(corner.x / 936) * 936 : corner.x) + next() * size),
        y: Math.min(356, corner.y + next() * size),
      }));

      const places = spread(spots, 64, bounds);

      expect(nearest(places), `run ${run}`).toBeGreaterThanOrEqual(64);
      expect(insideAll(places), `run ${run}`).toBe(true);
    }
  });
});

describe('discsOf', () => {
  it('discsOf_WhenAnIdeaHasNoAverage_ShouldDrawNoDiscForIt', () => {
    const discs = discsOf([{ x: 100, y: 100 }, null, { x: 900, y: 900 }]);

    expect(discs.map(({ item }) => item)).toEqual([0, 2]);
  });

  it('discsOf_WhenAveragesAreAtTheEnds_ShouldPutHighTopRightAndStayInside', () => {
    expect(spotOf(0, 0)).toEqual({ x: INSET, y: PLOT.height - INSET });
    expect(spotOf(1000, 1000)).toEqual({ x: PLOT.width - INSET, y: INSET });
    const discs = discsOf([
      { x: 0, y: 0 },
      { x: 0, y: 0 },
      { x: 0, y: 0 },
    ]);
    for (const { place } of discs) {
      expect(place.x).toBeGreaterThanOrEqual(INSET);
      expect(place.y).toBeLessThanOrEqual(PLOT.height - INSET);
    }
    expect(nearest(discs.map(({ place }) => place))).toBeGreaterThanOrEqual(DISC_GAP);
  });
});
