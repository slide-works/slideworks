// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createChecker } from '../check';
import {
  averageOf,
  kind,
  layoutMultiples,
  meanOf,
  scaleOf,
  shapesOf,
  textBoxes,
  whatHelps,
  writeValues,
  type MultiplesData,
} from './small-multiples';

interface Fs {
  readFileSync(path: URL, encoding: 'utf8'): string;
}
const fs = (
  globalThis as unknown as { process: { getBuiltinModule(id: 'node:fs'): Fs } }
).process.getBuiltinModule('node:fs');

const panels = [
  { name: 'One', values: [1, 2, 3] },
  { name: 'Two', values: [3, 1, 2] },
];
const valid = { x: ['a', 'b', 'c'], panels };

function errorsOf(data: unknown) {
  const c = createChecker();
  const result = kind.check(data, c);
  return { result, errors: c.errors };
}

describe('small-multiples kind', () => {
  it('check_WhenTheGuideSampleIsChecked_ShouldAcceptIt', () => {
    const guide = fs.readFileSync(
      new URL('../../../../contracts/pictures/small-multiples.md', import.meta.url),
      'utf8',
    );
    const file = JSON.parse(/```json\n([\s\S]*?)\n```/.exec(guide)![1]) as {
      kind: string;
      data: unknown;
    };
    expect(file.kind).toBe('small-multiples');
    expect(errorsOf(file.data).errors).toEqual([]);
  });

  it('check_WhenTheDataIsValid_ShouldReturnIt', () => {
    expect(errorsOf(valid)).toEqual({ result: valid, errors: [] });
  });

  it('check_WhenTheLimitsAreBroken_ShouldReportEachOne', () => {
    expect(errorsOf({ ...valid, x: ['a'] }).errors).toContain('data.x: at least 2 items');
    expect(errorsOf({ ...valid, x: Array.from({ length: 13 }, () => 'a') }).errors).toContain(
      'data.x: at most 12 items',
    );
    expect(errorsOf({ ...valid, x: ['a', 'b', 'x'.repeat(11)] }).errors).toEqual([
      'data.x[2]: at most 10 characters (got 11)',
    ]);
    expect(errorsOf({ ...valid, panels: [panels[0]] }).errors).toEqual([
      'data.panels: at least 2 items',
    ]);
    expect(
      errorsOf({ ...valid, panels: Array.from({ length: 9 }, () => panels[0]) }).errors,
    ).toEqual(['data.panels: at most 8 items']);
    expect(
      errorsOf({ ...valid, panels: [panels[0], { ...panels[1], name: 'n'.repeat(25) }] }).errors,
    ).toEqual(['data.panels[1].name: at most 24 characters (got 25)']);
    expect(errorsOf({ ...valid, unit: 'u'.repeat(9) }).errors).toEqual([
      'data.unit: at most 8 characters (got 9)',
    ]);
  });

  it('check_WhenAPanelHasTheWrongNumberOfValues_ShouldNameItsPath', () => {
    const wrong = [panels[0], panels[1], { name: 'Three', values: [1, 2, 3, 4, 5] }];
    expect(
      errorsOf({ x: ['a', 'b', 'c', 'd', 'e', 'f'], panels: [...wrong.slice(0, 2), wrong[2]] })
        .errors,
    ).toEqual([
      'data.panels[0].values: 3 values, but there are 6 x labels',
      'data.panels[1].values: 3 values, but there are 6 x labels',
      'data.panels[2].values: 5 values, but there are 6 x labels',
    ]);
  });

  it('check_WhenAKeyIsUnknownOrAValueIsMissing_ShouldReportItsPath', () => {
    expect(errorsOf({ ...valid, extra: 1 }).errors).toEqual(['data.extra: unknown field']);
    expect(errorsOf({ ...valid, panels: [panels[0], { values: [1, 2, 3] }] }).errors).toEqual([
      'data.panels[1].name: required',
    ]);
    expect(
      errorsOf({ ...valid, panels: [panels[0], { ...panels[1], values: [1, 'x', 3] }] }).errors
        .length,
    ).toBe(1);
  });

  it('check_WhenTwoPanelsShareAName_ShouldAcceptIt', () => {
    expect(
      errorsOf({ ...valid, panels: [panels[0], { ...panels[1], name: 'One' }] }).errors,
    ).toEqual([]);
  });

  it('averageOf_WhenPanelsDiffer_ShouldBeTheMeanOfAllPanelsAtEachX', () => {
    const data = {
      x: ['a', 'b'],
      panels: [
        { name: 'A', values: [1, 4] },
        { name: 'B', values: [2, 8] },
        { name: 'C', values: [6, 0] },
      ],
    };
    expect(averageOf(data)).toEqual([3, 4]);
    expect(meanOf(data.panels, 1)).toBe(4);
  });

  it('scaleOf_WhenAllValuesAreEqualOrZero_ShouldGiveARange', () => {
    for (const v of [0, 5]) {
      const t = scaleOf({
        x: ['a', 'b'],
        panels: [
          { name: 'A', values: [v, v] },
          { name: 'B', values: [v, v] },
        ],
      });
      expect(t.hi).toBeGreaterThan(t.lo);
      expect(Number.isFinite(t.lo + t.hi)).toBe(true);
    }
  });

  it('scaleOf_WhenValuesAreNegative_ShouldReachBelowZero', () => {
    const t = scaleOf({
      x: ['a', 'b'],
      panels: [
        { name: 'A', values: [-3, 2] },
        { name: 'B', values: [1, 1] },
      ],
    });
    expect(t.lo).toBeLessThan(0);
    expect(t.hi).toBeGreaterThanOrEqual(2);
  });

  it('writeValues_WhenSmallAndLargeMeet_ShouldKeepOneUnitAndOneNumberOfDecimals', () => {
    expect(writeValues([3000, 3], 'days')).toEqual(['3,000 days', '3 days']);
    expect(writeValues([2.1, 3], 'days')).toEqual(['2.1 days', '3.0 days']);
    expect(writeValues([3, 45, 3000, 164, 10, 0], 'days')).toEqual([
      '3 days',
      '45 days',
      '3,000 days',
      '164 days',
      '10 days',
      '0 days',
    ]);
    expect(writeValues([845, 45])).toEqual(['845', '45']);
    expect(writeValues([790, 45])).toEqual(['790', '45']);
    expect(writeValues([1250000, 800])).toEqual(['1,250K', '0.8K']);
    expect(writeValues([2160, 2.1], 'days')).toEqual(['2,160 days', '2.1 days']);
    expect(writeValues([250000, 2100, 800], '$')).toEqual(['$250K', '$2.1K', '$0.8K']);
    expect(writeValues([1250000, 450000])).toEqual(['1.25M', '0.45M']);
    expect(writeValues([12500, 18000], '$')).toEqual(['$12.5K', '$18.0K']);
    expect(writeValues([-3.5, 2], '%')).toEqual(['−3.5%', '2.0%']);
    expect(writeValues([84.5, 61.2], 'minutes')).toEqual(['84.5 minutes', '61.2 minutes']);
  });
});

// A small seeded generator, so a failure names a picture that comes back.
const generator = (seed: number) => () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 2 ** 32;
};
const SLOTS = {
  image: [1680, 580],
  'image-points': [936, 580],
  'image-right': [856, 840],
  column: [820, 620],
} as const;
const WORDS = [
  'Harbour',
  'inland',
  'rail',
  'Quayside',
  'depot',
  'Marina',
  'ferry',
  'line',
  'North',
  'region',
  'Lighthouse',
  'air',
  'cargo',
  'hub',
  'Customer',
  'support',
  'Checkout',
  'Search',
  'W',
  'MM',
];
const XS = ['Jan', 'Q1 2022', 'Sept 2026', '2026-01-01', '2012', 'Mon', 'W1', 'Dec 2026'];
const UNITS = [undefined, 'days', 'minutes', 'MWh', '%', '$', 'bookings', 'ms'];

function randomPicture(next: () => number) {
  const pick = <T>(list: readonly T[]) => list[Math.floor(next() * list.length)]!;
  const n = 2 + Math.floor(next() * 7);
  const length = 2 + Math.floor(next() * 11);
  const x = Array.from({ length }, (_, i) => (i === 0 || i === length - 1 ? pick(XS) : String(i)));
  const magnitude = 10 ** Math.floor(next() * 5 - 1);
  const panels = Array.from({ length: n }, () => {
    let name = '';
    while (name.length < 4 || next() < 0.6) {
      const word = pick(WORDS);
      if ((name + ' ' + word).trim().length > 24) break;
      name = (name + ' ' + word).trim();
    }
    const base = next() * magnitude * (next() < 0.15 ? -1 : 1);
    return {
      name,
      values: x.map(() => Math.round((base + (next() - 0.4) * magnitude) * 10) / 10),
      highlight: next() < 0.2 ? true : undefined,
    };
  });
  const [slot, [width, height]] = pick(Object.entries(SLOTS));
  const data: MultiplesData = { x, panels, unit: pick(UNITS), average: next() < 0.6 };
  return { slot, width, height, data };
}

const FAMILY = 'sans-serif';
type Pt = { x: number; y: number };
const near = (box: { x: number; y: number; w: number; h: number }, a: Pt, b: Pt, gap: number) => {
  for (let t = 0; t <= 1; t += 0.02) {
    const x = a.x + (b.x - a.x) * t;
    const y = a.y + (b.y - a.y) * t;
    if (x > box.x - gap && x < box.x + box.w + gap && y > box.y - gap && y < box.y + box.h + gap)
      return true;
  }
  return false;
};

describe('small-multiples layout', () => {
  it('layoutMultiples_WhenPicturesAreRandom_ShouldKeepEveryTextInItsPanelAndApartFromEveryOther', () => {
    const next = generator(2026);
    let drawn = 0;
    const problems: string[] = [];
    for (let k = 0; k < 400; k++) {
      const { slot, width, height, data } = randomPicture(next);
      const layout = layoutMultiples(data, width, height, FAMILY);
      if (!layout) continue;
      drawn++;
      const tag = `#${k} ${slot} ${JSON.stringify(data).slice(0, 160)}`;
      const boxes = textBoxes(data, layout, FAMILY);
      for (const [i, panel] of boxes.entries()) {
        const texts = [...panel.name, panel.value, panel.first, panel.last];
        if (layout.average?.panel === i) texts.push(layout.average.box);
        texts.forEach((a, m) => {
          if (
            a.x < -0.5 ||
            a.y < -0.5 ||
            a.x + a.w > layout.cw + 0.5 ||
            a.y + a.h > layout.ch + 0.5
          )
            problems.push(`${tag}: text ${m} of panel ${i} leaves its panel`);
          texts.slice(m + 1).forEach((b, o) => {
            if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h)
              problems.push(`${tag}: texts ${m} and ${m + 1 + o} of panel ${i} touch`);
          });
        });
        const at = layout.cellAt(i);
        if (at.x + layout.cw > width - 23 || at.y + layout.ch > height + 0.5 || at.x < 23)
          problems.push(`${tag}: panel ${i} leaves the picture`);
      }
      if (layout.average) {
        const { panel, box } = layout.average;
        const shapes = shapesOf(data, layout, panel);
        const own = shapes.points;
        for (const line of [own, shapes.averagePoints])
          for (let s = 1; s < line.length; s++)
            if (near(box, line[s - 1]!, line[s]!, 4))
              problems.push(`${tag}: "Average" touches a line`);
        const dot = shapes.end;
        if (
          dot.x > box.x - 10 &&
          dot.x < box.x + box.w + 10 &&
          dot.y > box.y - 10 &&
          dot.y < box.y + box.h + 10
        )
          problems.push(`${tag}: "Average" touches the dot`);
      }
    }
    expect(drawn).toBeGreaterThan(200);
    expect(problems.slice(0, 5)).toEqual([]);
  }, 120_000);

  it('layoutMultiples_WhenEightPanelsStackTheirValues_ShouldNeverWriteAValueWiderThanItsPanel', () => {
    const data: MultiplesData = {
      x: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug'],
      panels: [84.5, 61.2, 73.1, 46.8, 90.4, 37.6, 55.7, 69.3].map((v, i) => ({
        name: `Panel${i}`,
        values: [v, v, v, v, v, v, v, v],
      })),
      unit: 'minutes',
      average: true,
    };
    for (const [width, height] of Object.values(SLOTS)) {
      const layout = layoutMultiples(data, width, height, FAMILY);
      if (!layout) continue;
      expect(layout.valueW).toBeLessThanOrEqual(layout.cw);
      for (const panel of textBoxes(data, layout, FAMILY))
        expect(panel.value.x + panel.value.w).toBeLessThanOrEqual(layout.cw + 0.5);
    }
  });

  it('whatHelps_WhenARandomOrdinaryPictureIsRefused_ShouldNameWhatMakesItDraw', () => {
    const next = generator(7);
    let refused = 0;
    let helped = 0;
    const unmet: string[] = [];
    for (let k = 0; k < 3000 && refused < 40; k++) {
      const { width, height, data } = randomPicture(next);
      if (layoutMultiples(data, width, height, FAMILY)) continue;
      refused++;
      const help = whatHelps(data, width, height, FAMILY);
      if (help.length === 0) {
        unmet.push(`#${k} names nothing`);
        continue;
      }
      let all = true;
      for (const fix of help) {
        const changed = fix.apply(data, width, height);
        all &&= layoutMultiples(changed.data, changed.width, changed.height, FAMILY) !== undefined;
      }
      if (all) helped++;
      else unmet.push(`#${k} ${help.map((h) => h.words).join('; ')} does not draw`);
    }
    expect(refused).toBe(40);
    expect(unmet).toEqual([]);
    expect(helped).toBe(40);
  }, 120_000);

  it('whatHelps_WhenOnlyTheXLabelsAreLong_ShouldNameThemAndNotFewerLabels', () => {
    const names = [
      'Harbour inland rail',
      'Quayside depot',
      'Marina ferry line',
      'Dockside storage',
      'Canal barge route',
      'Customer support',
      'North region',
      'Lighthouse air cargo hub',
    ];
    const data: MultiplesData = {
      x: ['Q1 2022', 'Q2 2022', 'Q3 2022', 'Q4 2022'],
      panels: names.map((name, i) => ({ name, values: [1 + i, 2, 3, 4 + i] })),
      unit: 'days',
      average: true,
    };
    const long = { ...data, x: ['2026-01-01', 'a', 'b', '2026-12-31'] };
    const help = whatHelps(long, 820, 620, FAMILY).map((h) => h.words);
    expect(help.join(' ')).not.toContain('fewer x labels');
    if (layoutMultiples(long, 820, 620, FAMILY) === undefined)
      expect(help.some((h) => h.includes('first and last x label'))).toBe(true);
  });
});

describe('small-multiples shapes', () => {
  const data: MultiplesData = {
    x: ['a', 'b', 'c', 'd', 'e'],
    panels: [
      { name: 'Up', values: [1, 2, 3, 4, 6] },
      { name: 'Down', values: [4, -4.5, 1, 2, -1] },
      { name: 'Below', values: [-4, -3, -2, 0, 1] },
    ],
  };
  const layout = layoutMultiples(data, 1680, 580, FAMILY)!;

  it('shapesOf_WhenAPanelIsDrawn_ShouldPutTheDotOnItsLastValueAndStepEvenlyOverX', () => {
    for (const [i, p] of data.panels.entries()) {
      const s = shapesOf(data, layout, i);
      expect(s.end.x).toBeCloseTo(s.points[s.points.length - 1]!.x, 6);
      expect(s.end.y).toBeCloseTo(layout.yOf(p.values[p.values.length - 1]!), 6);
      expect(s.end.y).not.toBeCloseTo(layout.yOf(p.values[0]!), 3);
      const steps = s.points.slice(1).map((q, k) => q.x - s.points[k]!.x);
      for (const step of steps) expect(step).toBeCloseTo(steps[0]!, 6);
      expect(steps[0]).toBeGreaterThan(0);
      p.values.forEach((v, k) => expect(s.points[k]!.y).toBeCloseTo(layout.yOf(v), 6));
    }
    const first = shapesOf(data, layout, 0).points;
    expect(first[0]!.x).toBeCloseTo(layout.xs[0]!, 6);
    expect(first[4]!.x).toBeCloseTo(layout.xs[4]!, 6);
    expect(layout.xs[4]! - layout.xs[0]!).toBeCloseTo(layout.cw - 14, 6);
  });

  it('shapesOf_WhenAPanelCrossesZero_ShouldFadeFromTheZeroLineOnBothSidesAndSeeably', () => {
    const zero = layout.yOf(0);
    const up = shapesOf(data, layout, 0).fades;
    expect(up.map((f) => f.side)).toEqual(['up']);
    const crossing = shapesOf(data, layout, 1).fades;
    expect(crossing.map((f) => f.side).sort()).toEqual(['down', 'up']);
    const below = shapesOf(data, layout, 2).fades;
    expect(below.map((f) => f.side).sort()).toEqual(['down', 'up']);
    for (const f of [...up, ...crossing, ...below]) {
      expect(f.opacityAtLine).toBeGreaterThanOrEqual(0.2);
      expect(f.opacityAtLine).toBeLessThanOrEqual(0.4);
      expect(f.opacityAtZero).toBe(0);
      expect(f.zero).toBeCloseTo(zero, 6);
      // "up" is above the zero line (smaller y) and reaches the panel's highest value; "down" the lowest.
      if (f.side === 'up') {
        expect(f.far).toBeLessThan(zero);
        expect(f.clip.y + f.clip.h).toBeCloseTo(zero, 6);
      } else {
        expect(f.far).toBeGreaterThan(zero);
        expect(f.clip.y).toBeCloseTo(zero, 6);
      }
    }
    expect(crossing.find((f) => f.side === 'up')!.far).toBeCloseTo(layout.yOf(4), 6);
    expect(crossing.find((f) => f.side === 'down')!.far).toBeCloseTo(layout.yOf(-4.5), 6);
  });
});

describe('small-multiples "Average"', () => {
  it('layoutMultiples_WhenEveryPanelHoldsTheSameData_ShouldNotWriteAverageBesideNothing', () => {
    const same: MultiplesData = {
      x: ['a', 'b', 'c'],
      panels: [1, 2, 3].map((i) => ({ name: `Panel ${i}`, values: [5, 5, 5] })),
      average: true,
    };
    const layout = layoutMultiples(same, 1680, 580, FAMILY)!;
    expect(layout).toBeDefined();
    expect(layout.average).toBeUndefined();
  });

  it('layoutMultiples_WhenOnlyOnePanelDiffersFromTheMean_ShouldWriteAverageIn_ThatPanelsClearSpot', () => {
    const data: MultiplesData = {
      x: ['a', 'b', 'c', 'd'],
      panels: [
        { name: 'Flat', values: [5, 5, 5, 5] },
        { name: 'Same', values: [5, 5, 5, 5] },
        { name: 'Climb', values: [1, 4, 8, 12] },
      ],
      average: true,
    };
    const layout = layoutMultiples(data, 1680, 580, FAMILY)!;
    expect(layout.average).toBeDefined();
    const { panel, box } = layout.average!;
    const s = shapesOf(data, layout, panel);
    for (let k = 1; k < s.points.length; k++)
      expect(near(box, s.points[k - 1]!, s.points[k]!, 4)).toBe(false);
    // Where it is written the average line is told from the panel's own line.
    expect(
      Math.max(...s.points.map((q, k) => Math.abs(q.y - s.averagePoints[k]!.y))),
    ).toBeGreaterThan(8);
  });
});
