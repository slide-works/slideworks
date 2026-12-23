// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createChecker } from '../check';
import { kind } from './line';
import {
  cleanNumber,
  formatValue,
  shownLabels,
  spreadHeights,
  sumOf,
  tickWords,
  ticksFor,
  valueWords,
  wrapText,
} from './changeShared';
import { inWords } from './line';

interface Fs {
  readFileSync(path: URL, encoding: 'utf8'): string;
}
const fs = (
  globalThis as unknown as { process: { getBuiltinModule(id: 'node:fs'): Fs } }
).process.getBuiltinModule('node:fs');

const valid = { x: ['a', 'b'], series: [{ name: 'One', values: [1, 2] }] };

function errorsOf(data: unknown) {
  const c = createChecker();
  const result = kind.check(data, c);
  return { result, errors: c.errors };
}

describe('line kind', () => {
  it('check_WhenTheGuideSampleIsChecked_ShouldAcceptIt', () => {
    const guide = fs.readFileSync(
      new URL('../../../../contracts/pictures/line.md', import.meta.url),
      'utf8',
    );
    const file = JSON.parse(/```json\n([\s\S]*?)\n```/.exec(guide)![1]) as {
      kind: string;
      data: unknown;
    };
    expect(file.kind).toBe('line');
    expect(errorsOf(file.data).errors).toEqual([]);
  });

  it('check_WhenTheDataIsValid_ShouldReturnIt', () => {
    expect(errorsOf(valid)).toEqual({ result: valid, errors: [] });
  });

  it('check_WhenAValuesListIsTheWrongLength_ShouldNameTheSeries', () => {
    const { errors } = errorsOf({
      x: ['a', 'b', 'c', 'd', 'e', 'f'],
      series: [
        { name: 'A', values: [1, 2, 3, 4, 5, 6] },
        { name: 'B', values: [1, 2, 3, 4, 5] },
      ],
    });
    expect(errors).toEqual(['data.series[1].values: 5 values, but there are 6 x labels']);
  });

  it('check_WhenTheCompareLineIsTheWrongLength_ShouldRefuseIt', () => {
    expect(errorsOf({ ...valid, compare: { name: 'Plan', values: [1] } }).errors).toEqual([
      'data.compare.values: 1 values, but there are 2 x labels',
    ]);
  });

  it('check_WhenTwoSeriesAreHighlighted_ShouldRefuseIt', () => {
    const series = [
      { name: 'A', values: [1, 2], highlight: true },
      { name: 'B', values: [1, 2], highlight: true },
    ];
    expect(errorsOf({ ...valid, series }).errors).toEqual([
      'data.series: at most one series can be highlighted',
    ]);
  });

  it('check_WhenTheMarkerIsNotAnXLabel_ShouldRefuseIt', () => {
    expect(errorsOf({ ...valid, marker: { at: 'z', label: 'Launch' } }).errors).toEqual([
      'data.marker.at: must be one of the x labels',
    ]);
  });

  it('check_WhenTheLimitsAreBroken_ShouldReportEachOne', () => {
    const { errors } = errorsOf({
      x: ['x'],
      series: Array.from({ length: 5 }, () => ({ name: 'n'.repeat(25), values: [1] })),
      unit: 'u'.repeat(9),
    });
    expect(errors).toEqual([
      'data.x: at least 2 items',
      'data.series: at most 4 items',
      'data.unit: at most 8 characters (got 9)',
    ]);
    expect(errorsOf({ ...valid, x: Array.from({ length: 25 }, (_, i) => `${i}`) }).errors).toEqual([
      'data.x: at most 24 items',
    ]);
    expect(
      errorsOf({ ...valid, series: [{ name: 'n'.repeat(25), values: [1, 2] }] }).errors,
    ).toEqual(['data.series[0].name: at most 24 characters (got 25)']);
  });

  it('check_WhenAKeyIsUnknownOrAValueIsNull_ShouldReportIt', () => {
    expect(errorsOf({ ...valid, colour: 'red' }).errors).toEqual(['data.colour: unknown field']);
    expect(errorsOf({ ...valid, series: [{ name: 'A', values: [1, null] }] }).errors).toEqual([
      'data.series[0].values[1]: expected a number',
    ]);
  });

  it('formatValue_WhenSumsCarryFloatingNoise_ShouldWriteOneRoundedNumber', () => {
    expect(sumOf([0.1, 0.2])).toBe(0.3);
    expect(cleanNumber(0.1 + 0.2)).toBe(0.3);
    expect(formatValue(0.1 + 0.2, 1, '%')).toBe('0.3%');
  });

  it('formatValue_WhenNegativeOrHuge_ShouldUseARealMinusAndShortenMillions', () => {
    expect(formatValue(-4, 0)).toBe('−4');
    expect(formatValue(1234567, 0)).toBe('1.2M');
    expect(formatValue(12345, 0, '$')).toBe('$12,345');
    expect(formatValue(-0.001, 1)).toBe('0');
    expect(formatValue(2, 2, undefined, true)).toBe('2.00');
    expect(formatValue(2.5, 2)).toBe('2.5');
  });

  it('ticksFor_WhenValuesAreEqualZeroOrHuge_ShouldAlwaysGiveAScaleHoldingThem', () => {
    expect(ticksFor([0, 0], 4, true).values.length).toBeGreaterThan(1);
    const equal = ticksFor([7, 7], 4, true);
    expect(equal.lo).toBeLessThanOrEqual(7);
    expect(equal.hi).toBeGreaterThanOrEqual(7);
    const huge = ticksFor([1, 2, 9_000_000], 4, true);
    expect(huge.hi).toBeGreaterThanOrEqual(9_000_000);
  });

  // Finding 2: every tick label reads back as its tick, and no two read the same.
  for (const [name, values, zero] of [
    ['falling percents', [0.09, 0.08, 0.06, 0.04, 0.03, 0.02], true],
    ['tiny', [0.004, 0.003, 0.002, 0.001], true],
    ['1.2 million total', [300_000, 800_000, 1_200_000], true],
    ['negative millions', [-1_050_000, -1_030_000, -1_010_000], false],
  ] as const) {
    it(`tickWords_When${name.replace(/\W/g, '')}_ShouldReadBackAsTheTicksAndBeAllDifferent`, () => {
      const ticks = ticksFor(values, 4, zero);
      const words = tickWords(ticks);
      expect(new Set(words).size).toBe(words.length);
      const unit = (w: string) => (w.endsWith('M') ? 1e6 : w.endsWith('K') ? 1e3 : 1);
      words.forEach((word, i) => {
        const read = Number(word.replace('−', '-').replace(/[KM,]/g, '')) * unit(word);
        expect(Math.abs(read - ticks.values[i]!)).toBeLessThan(ticks.step / 100);
      });
    });
  }

  it('valueWords_WhenTheAxisIsInMillions_ShouldWriteTheValueLikeTheChartLayoutDoes', () => {
    const ticks = ticksFor([300_000, 1_200_000], 4, true);
    expect(valueWords(1_200_000, ticks, '฿')).toBe('฿1.2M');
    expect(valueWords(12_345, ticksFor([0, 20_000], 4, true), undefined)).toBe('12.35K');
    expect(valueWords(-4, ticksFor([-4, 3], 4, false), '%')).toBe('−4%');
    expect(valueWords(20, ticksFor([0, 30], 4, true), '°C')).toBe('20°C');
  });

  it('shownLabels_WhenThereAreMoreLabelsThanFit_ShouldKeepTheFirstAndTheLastAndNeverRunThemTogether', () => {
    const shown = shownLabels(24, 1000, 80);
    expect(shown.has(0) && shown.has(23)).toBe(true);
    expect(shown.size).toBeLessThan(24);
    expect(shownLabels(6, 1000, 40).size).toBe(6);
    // Room for one label only: the last is written alone.
    expect([...shownLabels(6, 100, 120)]).toEqual([5]);
  });

  it('spreadHeights_WhenLabelsDifferInHeight_ShouldKeepEachItsOwnGapAndTheLowestAboveTheBottom', () => {
    const ys = spreadHeights([100, 100, 100], [100, 40, 40], 8, { top: 0, bottom: 200 });
    expect(ys[1]! - ys[0]!).toBeGreaterThanOrEqual(0);
    const sorted = ys.map((y, i) => ({ y, h: [100, 40, 40][i]! })).sort((a, b) => a.y - b.y);
    for (let i = 1; i < sorted.length; i++)
      expect(sorted[i]!.y - sorted[i - 1]!.y).toBeGreaterThanOrEqual(
        (sorted[i]!.h + sorted[i - 1]!.h) / 2 + 8 - 1e-9,
      );
    const low = spreadHeights([190], [60], 8, { top: 0, bottom: 200 });
    expect(low[0]! + 30).toBeLessThanOrEqual(200);
  });

  it('inWords_WhenALineHasSeveralSeries_ShouldGiveEveryValueWithItsXLabelAndTheComparison', () => {
    const words = inWords({
      x: ['Jul', 'Aug', 'Sep'],
      series: [
        { name: 'Net flow', values: [-4, -2, 1] },
        { name: 'Pilot', values: [3, 4, 5] },
      ],
      compare: { name: 'Plan', values: [1, 2, 3] },
      unit: '%',
      marker: { at: 'Aug', label: 'Launch' },
    });
    expect(words).toContain('Net flow (%): Jul -4, Aug -2, Sep 1.');
    expect(words).toContain('Pilot (%): Jul 3, Aug 4, Sep 5.');
    expect(words).toContain('Compared with Plan (%): Jul 1, Aug 2, Sep 3.');
    expect(words).toContain('Marker "Launch" at Aug');
  });

  it('check_WhenTheMarkerLabelOccursTwice_ShouldRefuseItAtTheMarker', () => {
    const { errors } = errorsOf({
      x: ['Mon', 'Tue', 'Tue'],
      series: [{ name: 'One', values: [1, 2, 3] }],
      marker: { at: 'Tue', label: 'Go' },
    });
    expect(errors).toEqual([
      'data.marker.at: is more than one of the x labels, so the marker has no one place',
    ]);
  });

  it('wrapText_WhenAWordHasNoSpaces_ShouldBreakBetweenWholeLettersOnly', () => {
    for (const name of [
      'ระบบจัดการท่าเรือและคลังสินค้า',
      '港湾管理システムの保守と運用',
      'Hafenverwaltungssystemwartung',
    ]) {
      const lines = wrapText(name, 'sans-serif', 28, 600, 120);
      expect(lines.length).toBeGreaterThan(1);
      expect(lines.join('')).toBe(name);
      // Every piece starts on a letter boundary: no line begins with a combining mark.
      for (const line of lines) expect(/^\p{M}/u.test(line)).toBe(false);
      expect(lines.every((line) => line !== '')).toBe(true);
    }
    expect(wrapText('Northwind coastal freight', 'sans-serif', 28, 600, 200).join(' ')).toBe(
      'Northwind coastal freight',
    );
  });
});
