// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { ScatterData } from './scatter';
import { axisOf, directionOf, fromZero, trendOf, type Dot } from './scatter/geometry';
import {
  crosses,
  hits,
  inkOf,
  layoutScatter,
  NO_FIT,
  noRoomFor,
  SIZE,
  TREND,
  type ScatterLayout,
} from './scatter/layout';
import { wordsOf } from './scatter/words';

interface Fs {
  readFileSync(path: URL, encoding: 'utf8'): string;
}
const fs = (
  globalThis as unknown as { process: { getBuiltinModule(id: 'node:fs'): Fs } }
).process.getBuiltinModule('node:fs');
const guide = fs.readFileSync(
  new URL('../../../../contracts/pictures/scatter.md', import.meta.url),
  'utf8',
);
const sample = (JSON.parse(/```json\n([\s\S]*?)\n```/.exec(guide)![1]!) as { data: ScatterData })
  .data;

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

describe('scatter float noise', () => {
  for (const axis of ['x', 'y'] as const) {
    it(`layoutScatter_WhenTheValuesOn${axis.toUpperCase()}DifferOnlyByNoise_ShouldPlaceEveryDotInThePlot`, () => {
      const noisy = [0.3, 0.1 + 0.2, 0.3, 0.3];
      const dots = noisy.map((value, i): [number, number] =>
        axis === 'x' ? [value, i + 1] : [i + 1, value],
      );
      const l = laid(data({ groups: [{ name: 'Web', dots }] }));
      for (const [vx, vy] of dots) {
        expect(l.atX(vx)).toBeGreaterThanOrEqual(l.left);
        expect(l.atX(vx)).toBeLessThanOrEqual(l.right);
        expect(l.atY(vy)).toBeGreaterThanOrEqual(l.top);
        expect(l.atY(vy)).toBeLessThanOrEqual(l.bottom);
      }
      for (const value of Object.values(l.trend?.line ?? {}))
        expect(Number.isFinite(value)).toBe(true);
    });
  }
});

describe('scatter Trend word', () => {
  const web = (dots: [number, number][]) => data({ groups: [{ name: 'Web', dots }] });
  const wordInk = ({ trend }: ScatterLayout) => {
    const { x, y, anchor } = trend!.word;
    const width = measure(TREND, SIZE.name);
    const left = anchor === 'start' ? x : x - width;
    return inkOf({ left, right: left + width, top: 0, bottom: 0 }, y, SIZE.name);
  };

  it('layoutScatter_WhenADotLiesWhereTheWordWouldGo_ShouldTakeThePlaceThatCoversFewest', () => {
    // A nearly flat line, so the word would go above its end, where one dot lies.
    const { trend } = laid(
      web([
        [0, 50],
        [100, 50],
        [50, 100],
        [50, 0],
        [95, 58],
        [50, 42],
      ]),
      820,
      620,
    );
    expect(trend!.word.y).toBeGreaterThan(trend!.line.y2);
  });

  it('layoutScatter_WhenAFallingTrendEndsAtTheBottom_ShouldPutTheWordAboveAndClearOfTheLine', () => {
    const l = laid(
      web([
        [0, 100],
        [50, 50],
        [100, 0],
      ]),
      820,
      620,
    );
    expect(l.trend!.word.y).toBeLessThan(l.trend!.line.y2);
    expect(crosses(l.trend!.line, wordInk(l))).toBe(false);
    expect(wordInk(l).right).toBeLessThanOrEqual(820 - 8);
    expect(wordInk(l).top).toBeGreaterThanOrEqual(l.top - 20);
  });

  it('layoutScatter_WhenARisingTrendEndsAtTheTop_ShouldPutTheWordBelowAndClearOfTheLine', () => {
    const l = laid(
      web([
        [0, 0],
        [50, 50],
        [100, 100],
      ]),
      820,
      620,
    );
    expect(l.trend!.word.y).toBeGreaterThan(l.trend!.line.y2);
    expect(crosses(l.trend!.line, wordInk(l))).toBe(false);
    expect(wordInk(l).right).toBeLessThanOrEqual(820 - 8);
  });

  it('layoutScatter_WhenTheWordIsInTheWayOfAName_ShouldTryItsOtherPlacesBeforeRefusing', () => {
    // A falling trend with a name on its last dot, near the plot's bottom. With the last dot at 7, the word's best
    // place leaves the name none.
    for (const last of [1, 7]) {
      const d = data({
        groups: [
          {
            name: 'Web',
            dots: [
              [0, 100],
              [10, 40],
              [20, 12],
              [30, 6],
              [40, 3],
              [50, 2],
              [60, last],
            ],
          },
        ],
        names: [{ group: 'Web', dot: 7, label: 'Offline mode' }],
      });
      expect(laid(d, 820, 620).names).toHaveLength(1);
    }
  });
});

describe('scatter Trend word and the rings', () => {
  // The letters of a real picture are about this wide.
  const real = (text: string, size: number) => text.length * size * 0.55;
  const slots = [
    ['image', 1680, 580],
    ['image-points', 936, 580],
    ['image-right', 856, 840],
    ['column', 820, 620],
  ] as const;

  // What is wrong with the Trend word of a laid-out picture: on a named dot's ring, or on a name.
  function wordHits({ trend, names }: ScatterLayout): string[] {
    const { x, y, anchor } = trend!.word;
    const width = real(TREND, SIZE.name);
    const left = anchor === 'start' ? x : x - width;
    const word = { left, right: left + width, top: y - SIZE.name * 0.99, bottom: y + 7 };
    return names.flatMap(({ ring, box, label }) => {
      const round = {
        left: ring.x - 17,
        right: ring.x + 17,
        top: ring.y - 17,
        bottom: ring.y + 17,
      };
      return [
        ...(hits(word, round) ? [`on the ring of ${label}`] : []),
        ...(hits(word, box) ? [`on the name ${label}`] : []),
      ];
    });
  }

  it('layoutScatter_WhenTheWordsOnlyPlaceIsOnARing_ShouldMoveItOffTheRing', () => {
    const d = data({
      groups: [
        {
          name: 'Web',
          dots: [
            [0, 0],
            [20, 22],
            [40, 38],
            [60, 61],
            [80, 79],
            [100, 88],
          ],
        },
      ],
      names: [
        { group: 'Web', dot: 6, label: 'Payment method flows v2b' },
        { group: 'Web', dot: 3, label: 'Search' },
      ],
    });
    // Two widths of letter: at half an em the word was drawn on the ring, a little wider the name was refused.
    for (const em of [0.5, 0.55]) {
      const result = layoutScatter(d, 936, 580, (text, size) => text.length * size * em);
      if ('refused' in result) throw new Error(result.refused);
      expect(wordHits(result.layout)).toEqual([]);
    }
  });

  // 30 dots that fall or rise with some noise, the same for the same seed.
  function picture(seed: number, falls: boolean): ScatterData {
    let state = seed;
    const next = () => (state = (state * 1664525 + 1013904223) % 4294967296) / 4294967296;
    const slope = 0.3 + 0.7 * next();
    const noise = 5 + 30 * next();
    const dots = Array.from({ length: 30 }, (): [number, number] => {
      const x = Math.round(100 * next());
      const y = (falls ? 100 - x : x) * slope + noise * next();
      return [x, Math.round(y * 10) / 10];
    });
    const last = dots.reduce((best, [x], i) => (x > dots[best]![0] ? i : best), 0);
    return data({
      groups: [{ name: 'Web', dots }],
      names: [{ group: 'Web', dot: last + 1, label: 'Offline mode' }],
    });
  }

  it('layoutScatter_WithTheLastDotNamedInManyPictures_ShouldDrawEachWithTheWordOffRingAndName', () => {
    const wrong: string[] = [];
    let checked = 0;
    for (const [slot, width, height] of slots)
      for (const falls of [true, false])
        for (let seed = 1; seed <= 500; seed++) {
          const result = layoutScatter(picture(seed, falls), width, height, real);
          const found = 'refused' in result ? ['refused'] : wordHits(result.layout);
          const what = `${slot} ${falls ? 'falling' : 'rising'} seed ${seed}`;
          wrong.push(...found.map((problem) => `${what}: ${problem}`));
          checked++;
        }
    expect(checked).toBe(4000);
    expect(wrong).toEqual([]);
  });
});

describe('scatter names and the trend', () => {
  for (const [slot, width, height] of [
    ['image', 1680, 580],
    ['column', 820, 620],
  ] as const) {
    it(`layoutScatter_WithTheGuideSampleIn${slot === 'image' ? 'Image' : 'Column'}_ShouldKeepEveryNameOffTheTrend`, () => {
      // The sample is checked at the width its names are really drawn in, about half an em a letter.
      const result = layoutScatter(sample, width, height, (text, size) => text.length * size * 0.5);
      if ('refused' in result) throw new Error(result.refused);
      const l = result.layout;
      expect(l.names).toHaveLength(2);
      for (const name of l.names)
        expect(crosses(l.trend!.line, inkOf(name.box, name.y, SIZE.name)), name.label).toBe(false);
    });
  }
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
              [999_999_999_996, 1],
              [999_999_999_998, 2],
              [1_000_000_000_000, 3],
            ],
          },
        ],
      }),
      820,
      620,
    );
    expect(l.x.words.length).toBeGreaterThan(1);
    const widest = Math.max(...l.x.words.map((w) => measure(w, 26)));
    expect((l.right - l.left) / (l.x.words.length - 1)).toBeGreaterThan(widest);
    // The first and the last word stay on the picture.
    expect(l.left - measure(l.x.words[0]!, 26) / 2).toBeGreaterThanOrEqual(0);
    expect(l.right + measure(l.x.words.at(-1)!, 26) / 2).toBeLessThanOrEqual(820);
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

  it('wordsOf_WhenANamedValueIsTinyOrLarge_ShouldWriteItInFull', () => {
    const d = data({
      groups: [
        {
          name: 'Web',
          dots: [
            [0.0000001, 1_234_567],
            [-0.3, 1_249_999],
            [0.1 + 0.2, 3],
          ],
        },
      ],
      names: [
        { group: 'Web', dot: 1, label: 'First' },
        { group: 'Web', dot: 2, label: 'Second' },
      ],
    });
    expect(wordsOf(d)).toContain('First (Web): Lines 0.0000001, Hours 1,234,567.');
    expect(wordsOf(d)).toContain('Second (Web): Lines \u22120.3, Hours 1,249,999.');
  });
});
