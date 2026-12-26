// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { ScatterData } from './scatter';
import { axisOf, directionOf, fromZero, trendOf, type Dot } from './scatter/geometry';
import { hits, layoutScatter, NO_FIT, noRoomFor, type ScatterLayout } from './scatter/layout';
import { wordsOf } from './scatter/words';

// Every letter 0.6 em wide, a capital W a whole em.
const measure = (text: string, size: number) =>
  [...text].reduce((total, letter) => total + (letter === 'W' ? 1 : 0.6) * size, 0);

const data = (over: Partial<ScatterData> = {}): ScatterData => ({
  x: 'Lines',
  y: 'Hours',
  groups: [
    {
      name: 'Web',
      dots: [
        [0, 0],
        [50, 40],
        [100, 100],
      ],
    },
  ],
  ...over,
});

function laid(d: ScatterData, width = 1680, height = 580): ScatterLayout {
  const result = layoutScatter(d, width, height, measure);
  if ('refused' in result) throw new Error(result.refused);
  return result.layout;
}
const refusalOf = (d: ScatterData, width = 820, height = 620) => {
  const result = layoutScatter(d, width, height, measure);
  return 'refused' in result ? result.refused : undefined;
};

describe('scatter axes', () => {
  it('fromZero_WhenTheNearestIsOverHalfTheFarthest_ShouldLeaveZeroOut', () => {
    expect(fromZero([9800, 10200])).toBe(false);
    expect(fromZero([-10200, -9800])).toBe(false);
    expect(fromZero([5, 10])).toBe(true);
    expect(fromZero([-10, -5])).toBe(true);
    expect(fromZero([-100, -10])).toBe(true);
    expect(fromZero([-1, 100])).toBe(true);
    expect(fromZero([0, 100])).toBe(true);
  });

  it('axisOf_WhenValuesAreCloseTogether_ShouldSpreadThem', () => {
    const { ticks, words } = axisOf([9800, 10200], 4);
    expect(ticks.lo).toBeGreaterThanOrEqual(9700);
    expect(ticks.hi).toBeLessThanOrEqual(10300);
    expect(new Set(words).size).toBe(words.length);
  });
});

describe('scatter trend', () => {
  it('trendOf_WhenTheLineLeavesTheAxis_ShouldCutItThere', () => {
    const dots: Dot[] = [
      [0, 0],
      [1, 0],
      [2, 0],
      [3, 10],
    ];
    // y = 3x - 2: under the axis until x = 2/3.
    const line = trendOf(dots, 0, 10)!;
    expect(line.x1).toBeCloseTo(2 / 3);
    expect(line.y1).toBeCloseTo(0);
    expect(line.x2).toBe(3);
    expect(line.y2).toBeCloseTo(7);
    expect(trendOf(dots, 0, 5)!.x2).toBeCloseTo(7 / 3);
  });

  it('directionOf_ShouldSayRisesFallsOrFlat', () => {
    expect(
      directionOf([
        [0, 9],
        [1, 5],
        [2, 1],
      ]),
    ).toBe('falls');
    expect(
      directionOf([
        [0, 1],
        [2, 9],
      ]),
    ).toBe('rises');
    expect(
      directionOf([
        [0, 1],
        [1, 9],
        [2, 1],
      ]),
    ).toBe('is flat');
    expect(
      directionOf([
        [0.1, 7.3],
        [0.2, 7.3],
        [0.7, 7.3],
      ]),
    ).toBe('is flat');
  });

  it('layoutScatter_WhenTheTrendFalls_ShouldPutItsWordBelowTheEndInANarrowSlot', () => {
    const falling = data({
      groups: [
        {
          name: 'Web',
          dots: [
            [0, 90],
            [50, 60],
            [100, 20],
          ],
        },
      ],
    });
    const { trend } = laid(falling, 820, 620);
    expect(trend!.line.y2).toBeGreaterThan(trend!.line.y1);
    expect(trend!.word.y).toBeGreaterThan(trend!.line.y2);
    const low: [number, number][] = [
      [0, 0],
      [50, 90],
      [100, 60],
    ];
    const rising = laid(data({ groups: [{ name: 'Web', dots: low }] }), 820, 620).trend!;
    expect(rising.word.y).toBeLessThan(rising.line.y2);
  });

  it('layoutScatter_WhenTheDotsAreAllNegativeOrAllAtOneY_ShouldStayInsideThePlot', () => {
    for (const dots of [
      [
        [-30, -5],
        [-20, -9],
        [-10, -7],
      ],
      [
        [1, 5],
        [2, 5],
        [3, 5],
      ],
      [
        [1, 1],
        [2, 2],
        [3, 1000000],
      ],
    ] as [number, number][][]) {
      const l = laid(data({ groups: [{ name: 'Web', dots }] }));
      for (const [vx, vy] of dots) {
        expect(l.atX(vx)).toBeGreaterThanOrEqual(l.left);
        expect(l.atX(vx)).toBeLessThanOrEqual(l.right);
        expect(l.atY(vy)).toBeGreaterThanOrEqual(l.top);
        expect(l.atY(vy)).toBeLessThanOrEqual(l.bottom);
      }
      for (const y of [l.trend!.line.y1, l.trend!.line.y2]) {
        expect(y).toBeGreaterThanOrEqual(l.top - 0.001);
        expect(y).toBeLessThanOrEqual(l.bottom + 0.001);
      }
    }
  });
});

describe('scatter names', () => {
  const named = (dots: [number, number][], labels: string[]): ScatterData =>
    data({
      trend: false,
      groups: [{ name: 'Web', dots }],
      names: labels.map((label, i) => ({ group: 'Web', dot: i + 1, label })),
    });
  const clear = (l: ScatterLayout) => {
    l.names.forEach((a, i) =>
      l.names.slice(i + 1).forEach((b) => expect(hits(a.box, b.box)).toBe(false)),
    );
    for (const a of l.names) {
      expect(a.box.left).toBeGreaterThanOrEqual(l.left);
      expect(a.box.right).toBeLessThanOrEqual(l.right);
    }
  };

  it('layoutScatter_WhenNothingIsInTheWay_ShouldPutANameRight', () => {
    const l = laid(
      named(
        [
          [50, 50],
          [0, 0],
          [100, 100],
        ],
        ['Here'],
      ),
    );
    expect(l.names.map((n) => n.side)).toEqual(['right']);
  });

  it('layoutScatter_WhenDotsLieRightOfANamedDot_ShouldTakeTheSideThatCoversFewest', () => {
    const l = laid(
      named(
        [
          [50, 50],
          [54, 50],
          [0, 0],
          [100, 100],
        ],
        ['Here'],
      ),
    );
    expect(l.names[0]!.side).toBe('left');
  });

  it('layoutScatter_WhenTwoNamedDotsShareAPlace_ShouldPutTheNamesApart', () => {
    const l = laid(
      named(
        [
          [50, 50],
          [50, 50],
          [0, 0],
          [100, 100],
        ],
        ['First one', 'Second one'],
      ),
    );
    expect(l.names.map((n) => n.side)).toEqual(['right', 'left']);
    clear(l);
  });

  it('layoutScatter_WhenADotIsNamedInEveryCorner_ShouldPlaceAllFour', () => {
    for (const [width, height] of [
      [1680, 580],
      [820, 620],
    ]) {
      const l = laid(
        named(
          [
            [0, 0],
            [100, 0],
            [0, 100],
            [100, 100],
          ],
          ['Bottom left', 'Bottom right', 'Top left', 'Top right'],
        ),
        width,
        height,
      );
      expect(l.names).toHaveLength(4);
      clear(l);
    }
  });

  it('layoutScatter_WhenANameHasNoSide_ShouldRefuseInItsWords', () => {
    const dots: [number, number][] = [
      [50, 50],
      [0, 0],
      [100, 100],
    ];
    expect(refusalOf(named(dots, ['W'.repeat(24)]), 500)).toBe(noRoomFor('W'.repeat(24)));
  });
});

describe('scatter legend and titles', () => {
  const groups = (name: string) =>
    [0, 1, 2].map((i) => ({
      name: `${name}${i}`,
      dots: [
        [i, i],
        [i + 1, i],
      ] as [number, number][],
    }));

  it('layoutScatter_WhenTheLegendIsWide_ShouldWrapItOnceAndLowerThePlot', () => {
    const one = laid(data({ groups: groups('Team ') }), 820, 620);
    const two = laid(data({ groups: groups('Long team name ') }), 820, 620);
    expect(new Set(one.legend.map((i) => i.y)).size).toBe(1);
    expect(new Set(two.legend.map((i) => i.y)).size).toBe(2);
    expect(two.top).toBeGreaterThan(one.top);
  });

  it('layoutScatter_WhenTheLegendOrAnAxisNameCannotFit_ShouldRefuse', () => {
    expect(refusalOf(data({ groups: groups('W'.repeat(19)) }))).toBe(NO_FIT);
    expect(refusalOf(data({ x: 'W'.repeat(40) }))).toBe(NO_FIT);
    expect(refusalOf(data({ y: 'W'.repeat(40) }))).toBe(NO_FIT);
  });

  it('layoutScatter_WhenTickWordsAreLong_ShouldUseFewerTicks', () => {
    const l = laid(
      data({
        trend: false,
        groups: [
          {
            name: 'Web',
            dots: [
              [1e12, 1],
              [1e12 + 2, 2],
              [1e12 + 4, 3],
            ],
          },
        ],
      }),
      820,
      620,
    );
    const widest = Math.max(...l.x.words.map((w) => measure(w, 26)));
    expect((l.right - l.left) / (l.x.words.length - 1)).toBeGreaterThan(widest);
    // The first and the last word stay on the picture.
    expect(l.left - widest / 2).toBeGreaterThanOrEqual(0);
    expect(l.right + widest / 2).toBeLessThanOrEqual(820);
  });
});

describe('scatter words', () => {
  it('wordsOf_ShouldSayAxesGroupsTrendAndNamedDots', () => {
    const d = data({ names: [{ group: 'Web', dot: 2, label: 'Offline mode' }] });
    expect(wordsOf(d)).toBe(
      'Scatter of Hours (up) by Lines (across). Web: 3 dots. The trend rises. Offline mode (Web): Lines 50, Hours 40.',
    );
    expect(wordsOf({ ...d, trend: false })).not.toContain('trend');
  });
});
