// @vitest-environment node
import { describe, expect, it } from 'vitest';
import sizes from '@contracts/picture-sizes.json' with { type: 'json' };
import type { BoxPlotData } from './box-plot';
import { layoutBoxPlot, type BoxPlotLayout } from './box-plot/layout';

type Row = BoxPlotData['rows'][number];
type Slot = keyof typeof sizes;

const row = (label: string, values: number[], more: Partial<Row> = {}): Row => {
  const [p5, p25, p50, p75, p95] = values as [number, number, number, number, number];
  return { label, n: 1200, p5, p25, p50, p75, p95, ...more };
};
const lead = { highlight: true };
const usual = [2, 4, 6, 9, 14];
const slow = [5, 11, 19, 34, 58];
const data = (rows: Row[], more: Partial<BoxPlotData> = {}): BoxPlotData => ({
  of: 'builds',
  unit: 'min',
  rows,
  compare: { name: 'Target', value: 10 },
  ...more,
});

const place = (d: BoxPlotData, slot: Slot = 'image') => {
  const { width, height } = sizes[slot];
  return layoutBoxPlot(d, width, height, 'Body');
};
const placed = (d: BoxPlotData, slot: Slot = 'image'): BoxPlotLayout => {
  const layout = place(d, slot);
  if (!layout) throw new Error(`refused in ${slot}`);
  return layout;
};
const slots = Object.keys(sizes) as Slot[];
const wordsOfLead = (l: BoxPlotLayout) => l.rows.flatMap((r) => (r.words ? [r.words] : []));

describe('box plot layout', () => {
  it('check_WhenTheHighlightedRowIsFirstLastOrOnly_ShouldPlaceItsWordsInTheSlot', () => {
    const a = row('Search', usual);
    const b = row('Mobile app', slow, lead);
    for (const slot of slots)
      for (const rows of [[b, a], [a, b], [b]]) {
        const layout = placed(data(rows), slot);
        const [words, ...others] = wordsOfLead(layout);
        expect(others).toEqual([]);
        expect(words!.half.y).toBeLessThan(layout.rows[rows.indexOf(b)]!.centre);
        expect(words!.half.y).toBeGreaterThan(layout.headerY + 20);
        expect(layout.rows.at(-1)!.centre).toBeLessThan(layout.bottom);
        expect(words!.tail.y).toBeLessThan(layout.bottom);
      }
  });

  it('check_WhenTheHighlightedBoxIsAtEitherEndOfTheScale_ShouldKeepItsWordsBesideTheNames', () => {
    for (const slot of slots) {
      const { width } = sizes[slot];
      for (const values of [
        [0, 0, 1, 2, 3],
        [97, 98, 99, 100, 100],
      ]) {
        const layout = placed(
          data([row('Search', values, lead), row('Web', [0, 20, 50, 80, 100])]),
          slot,
        );
        const [{ half, tail }] = wordsOfLead(layout) as [
          NonNullable<(typeof layout.rows)[0]['words']>,
        ];
        expect(half.x).toBeGreaterThan(24 + layout.names.width);
        expect(half.x).toBeLessThan(width - 24);
        expect(tail.x).toBeGreaterThan(24 + layout.names.width);
        expect(tail.x).toBeLessThanOrEqual(width - 24);
      }
    }
  });

  it('check_WhenTheFivePercentilesAreEqual_ShouldPutThemAllAtOnePlace', () => {
    const [r] = placed(data([row('Search', [7, 7, 7, 7, 7])])).rows;
    expect([r!.p25, r!.p50, r!.p75, r!.p95]).toEqual([r!.p5, r!.p5, r!.p5, r!.p5]);
  });

  it('check_WhenABoxIsAboutAPixelWide_ShouldKeepItsWidthAboveZero', () => {
    const [r] = placed(
      data([row('Search', [1, 500, 501, 501, 1000]), row('Web', [0, 1, 2, 3, 4])]),
      'image',
    ).rows;
    expect(r!.p75 - r!.p25).toBeGreaterThan(0);
    expect(r!.p75 - r!.p25).toBeLessThan(2);
  });

  it('check_WhenOneRowIsAHundredTimesTheOthers_ShouldKeepEveryMarkInTheSlot', () => {
    for (const slot of slots) {
      const layout = placed(
        data([row('Search', usual), row('Web', [200, 400, 600, 900, 1400], lead)]),
        slot,
      );
      for (const r of layout.rows) {
        expect(r.p5).toBeGreaterThan(24 + layout.names.width);
        expect(r.p95).toBeLessThan(sizes[slot].width - 24);
        expect(r.p75).toBeGreaterThanOrEqual(r.p25);
      }
    }
  });

  it('check_WhenValuesAreNegative_ShouldStillTakeInZero', () => {
    const below = [-90, -70, -50, -40, -20];
    for (const rows of [[row('Search', below)], [row('Search', below), row('Web', usual)]]) {
      const layout = placed(data(rows, { compare: undefined }));
      const words = layout.ticks.map((t) => t.text);
      expect(words.some((t) => t === '0' || t === '0 min')).toBe(true);
      expect(words[0]).toMatch(/^−/);
      expect(layout.rows[0]!.p5).toBeLessThan(layout.rows[0]!.p95);
      expect(layout.compare).toBeUndefined();
    }
  });

  it('check_WhenTheComparisonIsAtZeroBeyondEveryRowOrAtTheLastTick_ShouldKeepItsNameOffTypical', () => {
    for (const slot of slots)
      for (const value of [0, 500, 60]) {
        const layout = placed(
          data([row('Search', slow)], { compare: { name: 'Target of the yr', value } }),
          slot,
        );
        const { compare } = layout;
        // Half the name's estimated width on each side of where it is centred.
        expect(compare!.x).toBeGreaterThan(24 + 100);
        expect(compare!.x).toBeLessThan(sizes[slot].width - 24 - 100);
        expect(compare!.at).toBeLessThan(sizes[slot].width - 24 - 40);
      }
  });

  it('check_WhenTheUnitIsSignPercentLongOrMissing_ShouldWriteItWhereItBelongs', () => {
    const textsWith = (unit: string | undefined) => {
      const layout = placed(data([row('Search', slow, lead)], { unit }));
      const [{ half, tail }] = wordsOfLead(layout) as [
        NonNullable<(typeof layout.rows)[0]['words']>,
      ];
      return [half.text, tail.text, layout.rows[0]!.typical, layout.ticks.at(-1)!.text];
    };
    expect(textsWith('min')).toEqual([
      'Half of builds: 11 to 34 min',
      '1 in 20: over 58 min',
      '19 min',
      '60 min',
    ]);
    expect(textsWith('$')).toEqual([
      'Half of builds: $11 to $34',
      '1 in 20: over $58',
      '$19',
      '$60',
    ]);
    expect(textsWith('%')).toEqual([
      'Half of builds: 11 to 34%',
      '1 in 20: over 58%',
      '19%',
      '60%',
    ]);
    expect(textsWith(undefined)).toEqual([
      'Half of builds: 11 to 34',
      '1 in 20: over 58',
      '19',
      '60',
    ]);
    expect(textsWith('requests')[1]).toBe('1 in 20: over 58 requests');
  });

  it('check_WhenTheValuesAreInTheHundreds_ShouldWriteTheTicksAsTheRowsDo', () => {
    const layout = placed(data([row('Search', [100, 300, 500, 700, 1000])], { unit: '%' }));
    const words = layout.ticks.map((t) => t.text);
    expect(words).toContain('200');
    expect(words.at(-1)).toBe('1,000%');
  });

  it('check_WhenTheAxisReachesTenThousandAndTheValuesDoNot_ShouldWriteBothInFull', () => {
    for (const [low, high] of [
      [200, 9500],
      [20, 12000],
    ] as const) {
      const layout = placed(
        data([row('Search', [low, 1100, 1900, 3400, high], lead)], { unit: 'ms' }),
      );
      expect(wordsOfLead(layout)[0]!.half.text).toBe('Half of builds: 1,100 to 3,400 ms');
      const words = layout.ticks.map((t) => t.text);
      expect(words.length).toBeGreaterThan(2);
      expect(words.filter((t) => t.includes('K'))).toEqual([]);
      expect(words.at(-1)).toMatch(/^1[02],000 ms$/);
    }
  });

  it('check_WhenTheRowsWriteThousandsAsK_ShouldWriteTheTicksSo', () => {
    // No comparison at 10: one small number keeps them all in full.
    const layout = placed(
      data([row('Search', [2000, 11000, 19000, 34000, 58000], lead)], { compare: undefined }),
    );
    expect(layout.rows[0]!.typical).toBe('19K min');
    expect(layout.ticks.at(-1)!.text).toBe('60K min');
  });

  it('check_WhenTheValuesLeaveTheScaleNoLength_ShouldStillPutEverythingInTheSlot', () => {
    const cases: [number[], number | undefined][] = [
      [[0, 0, 0, 0, 0], undefined],
      [[0, 0, 0, 0, 0], 0],
      [[0.3, 0.3, 0.3, 0.1 + 0.2, 0.1 + 0.2], 0.3],
      [[1e-7, 1e-7, 1e-7, 2e-7, 2e-7], undefined],
      [[-1e-7, -1e-7, 0, 0, 0], 0],
    ];
    for (const slot of slots)
      for (const [values, value] of cases) {
        const layout = placed(
          data([row('Search', values, lead), row('Web', values)], {
            // No unit: a ten millionth is written `0.000000`, and a unit after it is more than a narrow slot holds.
            unit: undefined,
            compare: value === undefined ? undefined : { name: 'Target', value },
          }),
          slot,
        );
        const xs = [
          ...layout.rows.flatMap((r) => [r.p5, r.p25, r.p50, r.p75, r.p95]),
          ...layout.rows.flatMap((r) => (r.words ? [r.words.half.x, r.words.tail.x] : [])),
          ...layout.ticks.flatMap((t) => [t.at, t.x]),
          ...(layout.compare ? [layout.compare.at, layout.compare.x] : []),
        ];
        expect(layout.ticks.length).toBeGreaterThan(1);
        for (const x of xs) {
          expect(Number.isFinite(x)).toBe(true);
          expect(x).toBeGreaterThanOrEqual(24);
          expect(x).toBeLessThanOrEqual(sizes[slot].width - 24);
        }
        const words = layout.ticks.map((t) => t.text);
        expect(new Set(words).size).toBe(words.length);
      }
  });

  it('check_WhenValuesAreTinyOrClose_ShouldSayEachOneInFull', () => {
    const layout = placed(
      data([row('Search', [-1e-7, 1e-7, 1234567, 1249999, 1249999.5])], {
        compare: { name: 'Target', value: 0.1 + 0.2 },
      }),
    );
    expect(layout.spoken).toEqual([
      'Search, 1,200 builds: typical 1,234,567 min, half of builds 0.0000001 min to 1,249,999 min, 5th percentile −0.0000001 min, 95th percentile 1,249,999.5 min.',
      'Target: 0.3 min.',
    ]);
  });

  it('check_WhenNoRowIsHighlighted_ShouldWriteEveryEndAndNoWords', () => {
    const layout = placed(data([row('Search', usual), row('Web', slow)]));
    expect(wordsOfLead(layout)).toEqual([]);
    expect(layout.rows.map((r) => r.end)).toEqual(['14', '58']);
  });

  it('check_WhenTheSlotIsNarrow_ShouldPutOneInTwentyUnderTheRow', () => {
    const d = data([row('Mobile app', slow, lead)]);
    const under = (slot: Slot) => {
      const [r] = placed(d, slot).rows;
      return r!.words!.tail.y > r!.centre;
    };
    expect(slots.filter(under)).toEqual(['image-points', 'image-right', 'column']);
  });

  it('check_WhenTheNamesCannotFit_ShouldRefuseThePicture', () => {
    expect(place(data([row('W'.repeat(28), usual)]), 'column')).toBeUndefined();
  });
});
