// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createChecker } from '../check';
import { kind, stackOrder, totalsOf } from './stacked';

interface Fs {
  readFileSync(path: URL, encoding: 'utf8'): string;
}
const fs = (
  globalThis as unknown as { process: { getBuiltinModule(id: 'node:fs'): Fs } }
).process.getBuiltinModule('node:fs');

const valid = {
  x: ['a', 'b'],
  series: [
    { name: 'One', values: [1, 2] },
    { name: 'Two', values: [3, 4] },
  ],
};

function errorsOf(data: unknown) {
  const c = createChecker();
  const result = kind.check(data, c);
  return { result, errors: c.errors };
}

describe('stacked kind', () => {
  it('check_WhenTheGuideSampleIsChecked_ShouldAcceptIt', () => {
    const guide = fs.readFileSync(
      new URL('../../../../contracts/pictures/stacked.md', import.meta.url),
      'utf8',
    );
    const file = JSON.parse(/```json\n([\s\S]*?)\n```/.exec(guide)![1]) as {
      kind: string;
      data: unknown;
    };
    expect(file.kind).toBe('stacked');
    expect(errorsOf(file.data).errors).toEqual([]);
  });

  it('check_WhenTheDataIsValid_ShouldReturnIt', () => {
    expect(errorsOf(valid)).toEqual({ result: valid, errors: [] });
  });

  it('check_WhenAValuesListIsTheWrongLength_ShouldNameTheSeries', () => {
    const x = ['a', 'b', 'c', 'd', 'e', 'f'];
    const { errors } = errorsOf({
      x,
      series: [
        { name: 'A', values: [1, 2, 3, 4, 5, 6] },
        { name: 'B', values: [1, 2, 3, 4, 5, 6] },
        { name: 'C', values: [1, 2, 3, 4, 5] },
      ],
    });
    expect(errors).toEqual(['data.series[2].values: 5 values, but there are 6 x labels']);
  });

  it('check_WhenAValueIsNegative_ShouldRefuseIt', () => {
    expect(
      errorsOf({ ...valid, series: [valid.series[0], { name: 'Two', values: [3, -1] }] }).errors,
    ).toEqual(['data.series[1].values[1]: at least 0']);
  });

  it('check_WhenTheLimitsAreBroken_ShouldReportEachOne', () => {
    expect(errorsOf({ ...valid, series: [valid.series[0]] }).errors).toEqual([
      'data.series: at least 2 items',
    ]);
    expect(
      errorsOf({ ...valid, series: Array.from({ length: 5 }, () => valid.series[0]) }).errors,
    ).toEqual(['data.series: at most 4 items']);
    expect(errorsOf({ ...valid, x: Array.from({ length: 13 }, (_, i) => `${i}`) }).errors).toEqual([
      'data.x: at most 12 items',
    ]);
    expect(errorsOf({ ...valid, unit: 'u'.repeat(9) }).errors).toEqual([
      'data.unit: at most 8 characters (got 9)',
    ]);
  });

  it('check_WhenTwoAreHighlightedOrAKeyIsUnknown_ShouldRefuseIt', () => {
    const series = valid.series.map((s) => ({ ...s, highlight: true }));
    expect(errorsOf({ ...valid, series }).errors).toEqual([
      'data.series: at most one series can be highlighted',
    ]);
    expect(errorsOf({ ...valid, mode: 'x' }).errors).toEqual(['data.mode: unknown field']);
  });

  it('stackOrder_WhenASeriesIsHighlighted_ShouldPutItOnTheBaseline', () => {
    expect(stackOrder([{}, {}, { highlight: true }])).toEqual([2, 0, 1]);
    expect(stackOrder([{}, {}, {}])).toEqual([0, 1, 2]);
  });

  it('totalsOf_WhenPartsCarryFloatingNoise_ShouldGiveOneRoundedTotal', () => {
    const series = [
      { name: 'a', values: [0.1, 0.7] },
      { name: 'b', values: [0.2, 0.1] },
    ];
    expect(totalsOf(series, 2)).toEqual([0.3, 0.8]);
  });
});
