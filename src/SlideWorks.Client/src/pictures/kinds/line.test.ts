// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createChecker } from '../check';
import { kind } from './line';
import { cleanNumber, formatValue, niceAxis, labelStep, sumOf, wrapText } from './changeShared';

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

  it('niceAxis_WhenValuesAreEqualZeroOrHuge_ShouldAlwaysGiveAScaleHoldingThem', () => {
    expect(niceAxis([0, 0], 4, true)).toEqual({ min: 0, max: 1, step: 0.25 });
    expect(niceAxis([7, 7], 4, true)).toEqual({ min: 0, max: 8, step: 2 });
    expect(niceAxis([-3, 5], 4, false)).toEqual({ min: -4, max: 6, step: 2 });
    const huge = niceAxis([1, 2, 9_000_000], 4, true);
    expect(huge.max).toBeGreaterThanOrEqual(9_000_000);
  });

  it('labelStep_WhenThereAreMoreLabelsThanFit_ShouldSkipSomeAndKeepTheLast', () => {
    expect(labelStep(24, 1000, 40)).toBeGreaterThan(1);
    expect(labelStep(6, 1000, 40)).toBe(1);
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
