// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { ScatterData } from './scatter';
import { axisOf, directionOf, fromZero, trendOf, type Dot, type Line } from './scatter/geometry';
import {
  crosses,
  hits,
  inkOf,
  layoutScatter,
  NO_FIT,
  noRoomFor,
  SIZE,
  TREND,
  type Box,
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

const gapBetween = (a: Box, b: Box) =>
  Math.hypot(
    Math.max(0, a.left - b.right, b.left - a.right),
    Math.max(0, a.top - b.bottom, b.top - a.bottom),
  );
// From a box to the nearest of many points along the line.
const toLine = (box: Box, { x1, y1, x2, y2 }: Line) =>
  Math.min(
    ...Array.from({ length: 2001 }, (_, i) => {
      const x = x1 + ((x2 - x1) * i) / 2000;
      const y = y1 + ((y2 - y1) * i) / 2000;
      return gapBetween(box, { left: x, right: x, top: y, bottom: y });
    }),
  );

describe('scatter Trend word', () => {
  const web = (dots: [number, number][]) => data({ groups: [{ name: 'Web', dots }] });
  const wordInk = ({ trend }: ScatterLayout) => {
    const { x, y, anchor } = trend!.word;
    const width = measure(TREND, SIZE.name);
    const left = anchor === 'start' ? x : x - width;
    return inkOf({ left, right: left + width, top: 0, bottom: 0 }, y, SIZE.name);
  };

  const slots = [
    ['Image', 1680, 580],
    ['ImagePoints', 936, 580],
    ['ImageRight', 856, 840],
    ['Column', 820, 620],
  ] as const;
  // The square of a dot's mark.
  const dotBox = (l: ScatterLayout, [vx, vy]: [number, number]): Box => ({
    left: l.atX(vx) - 9,
    right: l.atX(vx) + 9,
    top: l.atY(vy) - 9,
    bottom: l.atY(vy) + 9,
  });

  for (const [slot, width, height] of slots) {
    it(`layoutScatter_WhenTheLinesEndIsFreeIn${slot}_ShouldPutTheWordThere`, () => {
      const { trend } = laid(
        web([
          [0, 0],
          [50, 90],
          [100, 60],
        ]),
        width,
        height,
      );
      const { line, word } = trend!;
      // Right of the end where the picture is wide, otherwise above it.
      expect(word).toEqual(
        width >= 1000
          ? { x: line.x2 + 22, y: line.y2 + 9, anchor: 'start' }
          : { x: line.x2, y: line.y2 - 18, anchor: 'end' },
      );
    });
  }

  it('layoutScatter_WhenTheLinesEndIsTaken_ShouldTakeTheFirstFreeSpotCountedFromIt', () => {
    // A nearly flat line with one dot where the word would go, above its end.
    const dots: [number, number][] = [
      [0, 50],
      [100, 50],
      [50, 100],
      [50, 0],
      [95, 58],
      [50, 42],
    ];
    const l = laid(web(dots), 820, 620);
    const { line } = l.trend!;
    const length = Math.hypot(line.x2 - line.x1, line.y2 - line.y1);
    const step = { x: (4 * (line.x2 - line.x1)) / length, y: (4 * (line.y2 - line.y1)) / length };
    const word = wordInk(l);
    expect(toLine(word, line)).toBeLessThan(12);
    expect(line.x2 - l.trend!.word.x).toBeLessThan(80);
    // One step nearer the end, the word would leave the picture or come too near a dot.
    const nearer = {
      left: word.left + step.x,
      right: word.right + step.x,
      top: word.top + step.y,
      bottom: word.bottom + step.y,
    };
    expect(
      nearer.right > 820 - 8 || dots.some((dot) => gapBetween(nearer, dotBox(l, dot)) < 8),
    ).toBe(true);
  });

  it('layoutScatter_WhenTheFirstSpotNearlyTouchesADot_ShouldTakeOneClearOfEveryDot', () => {
    // A steep line that leaves the plot at the top, with dots beside its end.
    const dots = Array.from({ length: 20 }, (_, i): [number, number] => [
      55 + i * 2.3,
      i * 10 + [6, -5, 3, -7, 4][i % 5]!,
    ]);
    const l = laid(web(dots), 856, 840);
    const word = wordInk(l);
    expect(Math.min(...dots.map((dot) => gapBetween(word, dotBox(l, dot))))).toBeGreaterThanOrEqual(
      8,
    );
  });

  it('layoutScatter_WhenTheWordIsUnderAFallingLine_ShouldLeaveTheGapItLeavesAboveARisingOne', () => {
    const end = (dots: [number, number][]) => laid(web(dots), 820, 620);
    // The last dot is on the line's end.
    const falling = end([
      [0, 90],
      [50, 60],
      [100, 30],
    ]);
    const rising = end([
      [0, 0],
      [50, 90],
      [100, 60],
    ]);
    expect(wordInk(falling).top - falling.trend!.line.y2).toBeCloseTo(18);
    expect(rising.trend!.line.y2 - rising.trend!.word.y).toBeCloseTo(18);
  });

  it('layoutScatter_WhenADotLiesWhereTheWordWouldGo_ShouldSlideToAPlaceThatCoversNone', () => {
    // A nearly flat line, so the word would go above its end, where one dot lies.
    const dots: [number, number][] = [
      [0, 50],
      [100, 50],
      [50, 100],
      [50, 0],
      [95, 58],
      [50, 42],
    ];
    const l = laid(web(dots), 820, 620);
    for (const [vx, vy] of dots) {
      const dot = {
        left: l.atX(vx) - 9,
        right: l.atX(vx) + 9,
        top: l.atY(vy) - 9,
        bottom: l.atY(vy) + 9,
      };
      expect(hits(wordInk(l), dot)).toBe(false);
    }
    expect(toLine(wordInk(l), l.trend!.line)).toBeLessThan(12);
  });

  it('layoutScatter_WhenAFallingTrendEndsAtTheBottom_ShouldSlideTheWordBackRightAgainstTheLine', () => {
    const l = laid(
      web([
        [0, 100],
        [50, 50],
        [100, 0],
      ]),
      820,
      620,
    );
    expect(crosses(l.trend!.line, wordInk(l))).toBe(false);
    expect(toLine(wordInk(l), l.trend!.line)).toBeLessThan(12);
    expect(wordInk(l).right).toBeLessThanOrEqual(820 - 8);
    expect(wordInk(l).bottom).toBeLessThanOrEqual(l.bottom + 18);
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

describe('scatter Trend word and the names', () => {
  // The letters of a real picture are about this wide.
  const real = (text: string, size: number) => text.length * size * 0.55;
  const slots = [
    ['image', 1680, 580],
    ['image-points', 936, 580],
    ['image-right', 856, 840],
    ['column', 820, 620],
  ] as const;

  // What is wrong with the Trend word of a laid-out picture: on a named dot's ring or on a name, or no nearer to its
  // line than to one of them, so it would be read as that dot's name.
  function wordProblems({ trend, names }: ScatterLayout): string[] {
    const { x, y, anchor } = trend!.word;
    const width = real(TREND, SIZE.name);
    const left = anchor === 'start' ? x : x - width;
    // The word has no letter under its baseline.
    const word = { left, right: left + width, top: y - SIZE.name * 0.75, bottom: y };
    const off = toLine(word, trend!.line);
    return names.flatMap(({ ring, box, y: baseline, label }) => {
      const round = gapBetween(word, { left: ring.x, right: ring.x, top: ring.y, bottom: ring.y });
      const name = gapBetween(word, inkOf(box, baseline, SIZE.name));
      return [
        ...(round - 17 > off ? [] : [`no nearer to the line than to the ring of ${label}`]),
        ...(name > off ? [] : [`no nearer to the line than to the name ${label}`]),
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
      expect(wordProblems(result.layout)).toEqual([]);
    }
  });

  // Pictures a review found the word read as a dot's name in, at the width of the real letters, about half an em.
  const reviewed: [string, number, number, [number, number][], ScatterData['names']][] = [
    [
      'TheLastDotNamedInImage',
      1680,
      580,
      [
        [978, 0],
        [977, 0],
        [939, 0],
        [900, 231],
        [810, 111],
        [801, 112],
        [799, 154],
        [791, 85],
        [783, 90],
        [740, 269],
        [711, 353],
        [709, 343],
        [694, 218],
        [683, 268],
        [630, 235],
        [621, 297],
        [605, 401],
        [568, 286],
        [550, 589],
        [427, 654],
        [420, 493],
        [298, 850],
        [294, 679],
        [276, 614],
        [266, 842],
        [174, 950],
        [147, 980],
        [83, 818],
        [63, 812],
        [44, 1009],
      ],
      [{ group: 'Web', dot: 1, label: 'Offline mode' }],
    ],
    [
      'ThreeNamesInImagePoints',
      936,
      580,
      [
        [975, 153],
        [944, 68],
        [923, 169],
        [911, 139],
        [904, 68],
        [903, 194],
        [878, 57],
        [837, 77],
        [809, 252],
        [803, 203],
        [765, 134],
        [756, 136],
        [715, 259],
        [660, 200],
        [649, 214],
        [636, 251],
        [540, 555],
        [511, 509],
        [415, 625],
        [336, 718],
        [265, 604],
        [263, 677],
        [244, 750],
        [219, 635],
        [214, 786],
        [187, 723],
        [124, 938],
        [101, 1016],
        [72, 1004],
        [34, 890],
      ],
      [
        { group: 'Web', dot: 1, label: 'Offline mode' },
        { group: 'Web', dot: 11, label: 'Search rewrite' },
        { group: 'Web', dot: 21, label: 'New checkout' },
      ],
    ],
    [
      'FiveNamesInImageRight',
      856,
      840,
      [
        [992, 1105],
        [944, 829],
        [929, 793],
        [906, 972],
        [888, 911],
        [887, 793],
        [881, 1015],
        [867, 934],
        [817, 868],
        [649, 536],
        [633, 489],
        [620, 671],
        [477, 486],
        [407, 499],
        [402, 456],
        [398, 531],
        [391, 392],
        [274, 310],
        [204, 225],
        [165, 76],
        [153, 49],
        [123, 103],
        [117, 183],
        [110, 227],
        [65, 38],
        [64, 138],
        [62, 116],
        [54, 147],
        [51, 0],
        [42, 186],
      ],
      [
        { group: 'Web', dot: 1, label: 'Offline mode' },
        { group: 'Web', dot: 7, label: 'Search rewrite' },
        { group: 'Web', dot: 13, label: 'New checkout' },
        { group: 'Web', dot: 19, label: 'Dark theme' },
        { group: 'Web', dot: 25, label: 'Sign-in page' },
      ],
    ],
    [
      'FiveNamesAtTheEndInImageRight',
      856,
      840,
      [
        [995, 1013],
        [885, 736],
        [870, 1001],
        [825, 692],
        [818, 702],
        [803, 689],
        [801, 678],
        [753, 676],
        [732, 598],
        [650, 518],
        [606, 626],
        [582, 652],
        [573, 444],
        [526, 592],
        [523, 584],
        [473, 479],
        [465, 470],
        [453, 345],
        [324, 230],
        [248, 181],
        [163, 47],
        [148, 85],
        [127, 71],
        [123, 107],
        [122, 148],
        [97, 75],
        [76, 39],
        [70, 95],
        [6, 0],
        [0, 102],
      ],
      [
        { group: 'Web', dot: 1, label: 'Offline mode' },
        { group: 'Web', dot: 2, label: 'Search rewrite' },
        { group: 'Web', dot: 3, label: 'New checkout' },
        { group: 'Web', dot: 4, label: 'Dark theme' },
        { group: 'Web', dot: 5, label: 'Sign-in page' },
      ],
    ],
  ];
  for (const [what, width, height, dots, names] of reviewed) {
    it(`layoutScatter_With${what}_ShouldKeepTheWordNearerToItsLineThanToAName`, () => {
      const d = data({ groups: [{ name: 'Web', dots }], names });
      const result = layoutScatter(d, width, height, (text, size) => text.length * size * 0.5);
      if ('refused' in result) throw new Error(result.refused);
      expect(wordProblems(result.layout)).toEqual([]);
    });
  }

  it('layoutScatter_WhenThereIsRoom_ShouldLeaveALineOfTextBetweenTheWordAndAName', () => {
    // Nearer than that, the reviewed picture had the word stacked over the name, as one name of two lines.
    const [, width, height, dots, names] = reviewed[0]!;
    const d = data({ groups: [{ name: 'Web', dots }], names });
    const result = layoutScatter(d, width, height, (text, size) => text.length * size * 0.5);
    if ('refused' in result) throw new Error(result.refused);
    const { trend, names: placed } = result.layout;
    const { x, y, anchor } = trend!.word;
    const wide = TREND.length * SIZE.name * 0.5;
    const left = anchor === 'start' ? x : x - wide;
    const word = { left, right: left + wide, top: y - SIZE.name * 0.75, bottom: y };
    const name = placed[0]!;
    expect(gapBetween(word, inkOf(name.box, name.y, SIZE.name))).toBeGreaterThan(
      toLine(word, trend!.line) + SIZE.name - 1,
    );
  });

  it('layoutScatter_WhenTheRingIsNearerThanTheName_ShouldStillKeepTheWordNearerToItsLine', () => {
    const d = data({
      groups: [
        {
          name: 'Web',
          dots: [
            [90, 90],
            [50, 10],
            [70, 40],
          ],
        },
      ],
      names: [{ group: 'Web', dot: 1, label: 'Search' }],
    });
    const result = layoutScatter(d, 936, 580, (text, size) => text.length * size * 0.5);
    if ('refused' in result) throw new Error(result.refused);
    expect(wordProblems(result.layout)).toEqual([]);
  });

  // 30 dots that fall or rise with some noise, the same for the same seed.
  function picture(seed: number, falls: boolean, places: number[]): ScatterData {
    let state = seed;
    const next = () => (state = (state * 1664525 + 1013904223) % 4294967296) / 4294967296;
    const slope = 0.3 + 0.7 * next();
    const noise = 5 + 30 * next();
    const dots = Array.from({ length: 30 }, (): [number, number] => {
      const x = Math.round(100 * next());
      const y = (falls ? 100 - x : x) * slope + noise * next();
      return [x, Math.round(y * 10) / 10];
    });
    // The names go on dots at these places, counted from the right.
    const order = dots.map((_, i) => i).sort((a, b) => dots[b]![0] - dots[a]![0]);
    const labels = ['Offline mode', 'Search rewrite', 'New checkout', 'Dark theme', 'Sign-in page'];
    return data({
      groups: [{ name: 'Web', dots }],
      names: places.map((place, i) => ({
        group: 'Web',
        dot: order[place]! + 1,
        label: labels[i]!,
      })),
    });
  }

  // How many of the 32 pictures of a slot may be refused with three and with five names: as many as when the word could
  // leave its line.
  const mayRefuse = {
    image: [0, 1],
    'image-points': [0, 2],
    'image-right': [0, 1],
    column: [0, 2],
  };

  for (const [slot, width, height] of slots) {
    it(`layoutScatter_WithManyPicturesIn_${slot}_ShouldKeepTheWordNearerToItsLineThanToAName`, () => {
      const wrong: string[] = [];
      const counts = [[0], [0, 10, 20], [0, 6, 12, 18, 24]].map((places) => {
        const count = { checked: 0, drawn: 0, refused: 0 };
        for (const falls of [true, false])
          for (let seed = 1; seed <= 16; seed++) {
            const result = layoutScatter(picture(seed, falls, places), width, height, real);
            count.checked++;
            if ('refused' in result) {
              count.refused++;
              continue;
            }
            if (result.layout.trend) count.drawn++;
            wrong.push(
              ...wordProblems(result.layout).map(
                (problem) => `${places.length} ${falls ? 'falling' : 'rising'} ${seed}: ${problem}`,
              ),
            );
          }
        return count;
      });
      expect(wrong).toEqual([]);
      expect(counts.map((c) => c.checked)).toEqual([32, 32, 32]);
      for (const c of counts) expect(c.drawn).toBe(c.checked - c.refused);
      expect(counts[0]!.refused).toBe(0);
      expect(counts[1]!.refused).toBeLessThanOrEqual(mayRefuse[slot][0]!);
      expect(counts[2]!.refused).toBeLessThanOrEqual(mayRefuse[slot][1]!);
    });
  }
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
