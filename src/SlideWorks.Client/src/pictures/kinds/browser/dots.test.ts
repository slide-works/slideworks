// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { layOutDots, spreadDots } from './dots';
import { APART, RADIUS, faults, hasRoom, randomCase, seeded, type Shape } from './dots.cases';

const percent = (box: Shape, notes: [number, number][]) =>
  notes.map(([x, y]) => ({ x: (x / 100) * box.width, y: (y / 100) * box.height }));
const around = (points: { x: number; y: number }[], box: Shape) => {
  const laid = layOutDots(points, box, RADIUS);
  return {
    placed: laid?.dots,
    faults: laid === undefined ? [] : faults(points, box, laid.dots, laid.groups),
  };
};

describe('spreadDots', () => {
  const box = { width: 400, height: 300 };

  it('spreadDots_WhenAPointIsAtACorner_ShouldKeepTheDotWholeInsideTheBox', () => {
    expect(
      spreadDots(
        [
          { x: 0, y: 0 },
          { x: 400, y: 300 },
        ],
        box,
        RADIUS,
      ),
    ).toEqual([
      { x: 20, y: 20 },
      { x: 380, y: 280 },
    ]);
  });

  it('spreadDots_WhenPointsAreFarApart_ShouldLeaveThemWhereTheyAre', () => {
    const points = [
      { x: 100, y: 100 },
      { x: 300, y: 200 },
    ];
    expect(spreadDots(points, box, RADIUS)).toEqual(points);
  });

  it('spreadDots_WhenFiveNotesAreOnOnePoint_ShouldPutThemApartInTheOrderOfTheirNumbers', () => {
    const points = Array(5).fill({ x: 200, y: 150 });
    const found = around(points, box);
    expect(found.faults).toEqual([]);
    const xs = found.placed!.map((p) => p.x);
    expect(xs).toEqual([...xs].sort((a, b) => a - b));
    expect(new Set(xs).size).toBe(5);
  });

  // The reviewer's own examples, each on the screenshot it was seen on.
  const sample = { width: 758, height: 474 };
  const named: [string, Shape, [number, number][]][] = [
    [
      'five along a toolbar, 2 percent apart',
      sample,
      [
        [10, 6],
        [12, 6],
        [14, 6],
        [16, 6],
        [18, 6],
      ],
    ],
    [
      'three icons 1.5 percent apart',
      sample,
      [
        [70, 5],
        [71.5, 5],
        [73, 5],
      ],
    ],
    [
      'three icons 1.8 percent apart on a smaller screenshot',
      { width: 560, height: 350 },
      [
        [70, 5],
        [71.8, 5],
        [73.6, 5],
      ],
    ],
    [
      'a menu of five down the left of a 640x300 crop',
      { width: 320, height: 150 },
      [
        [20, 15],
        [20, 32],
        [20, 50],
        [20, 67],
        [20, 85],
      ],
    ],
    [
      'five down the right edge of a 400x250 crop',
      { width: 200, height: 125 },
      [
        [97, 10],
        [97, 30],
        [97, 50],
        [97, 70],
        [97, 90],
      ],
    ],
    [
      'five down the middle of a 1600x200 strip',
      { width: 800, height: 100 },
      [
        [50, 10],
        [50, 30],
        [50, 50],
        [50, 70],
        [50, 90],
      ],
    ],
  ];
  for (const [name, shape, notes] of named)
    it(`spreadDots_WhenTheNotesAre ${name}_ShouldKeepTheirOrderApartAndInside`, () => {
      const points = percent(shape, notes);
      const found = around(points, shape);
      expect(found.placed).toBeDefined();
      expect(found.faults).toEqual([]);
    });

  it('spreadDots_WhenFiveDotsCannotBeLaidApartInTheBox_ShouldRefuseThem', () => {
    const shape = { width: 90, height: 90 };
    expect(
      spreadDots(
        percent(shape, [
          [10, 10],
          [20, 20],
          [30, 30],
          [40, 40],
          [50, 50],
        ]),
        shape,
        RADIUS,
      ),
    ).toBeUndefined();
  });

  it('spreadDots_WhenTheBoxIsNotAsHighAsADot_ShouldRefuseEvenOneDot', () => {
    expect(spreadDots([{ x: 10, y: 10 }], { width: 300, height: 30 }, RADIUS)).toBeUndefined();
  });

  it('spreadDots_WhenNotesAreRandom_ShouldKeepOrderGapAndInsideAndRefuseOnlyWithoutRoom', () => {
    const next = seeded(20261224);
    let refused = 0;
    for (let n = 0; n < 3000; n += 1) {
      const { points, box: shape } = randomCase(next);
      const laid = layOutDots(points, shape, RADIUS);
      if (laid === undefined) {
        refused += 1;
        expect(hasRoom(points.length, shape), JSON.stringify({ points, shape })).toBe(false);
        continue;
      }
      expect(
        faults(points, shape, laid.dots, laid.groups).join('; '),
        JSON.stringify({ points, shape }),
      ).toBe('');
    }
    expect(refused).toBeGreaterThan(0);
    expect(refused).toBeLessThan(600);
  });

  it('spreadDots_WhenTheRoomIsExactlyEnough_ShouldPlaceTheDotsInIt', () => {
    expect(APART).toBe(44);
    const shape = { width: 40 + 44, height: 40 };
    const placed = spreadDots(
      [
        { x: 42, y: 20 },
        { x: 43, y: 20 },
      ],
      shape,
      RADIUS,
    )!;
    expect(placed).toEqual([
      { x: 20, y: 20 },
      { x: 64, y: 20 },
    ]);
  });
});
