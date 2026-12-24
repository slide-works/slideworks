// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createChecker } from '../check';
import { kind, peakOf, wordsFor } from './heatmap';

interface Fs {
  readFileSync(path: URL, encoding: 'utf8'): string;
}
const fs = (
  globalThis as unknown as { process: { getBuiltinModule(id: 'node:fs'): Fs } }
).process.getBuiltinModule('node:fs');

const valid = {
  x: ['a', 'b'],
  y: ['r1', 'r2'],
  values: [
    [1, null],
    [3, 4],
  ],
};

function errorsOf(data: unknown) {
  const c = createChecker();
  const result = kind.check(data, c);
  return { result, errors: c.errors };
}

describe('heatmap kind', () => {
  it('check_WhenTheGuideSampleIsChecked_ShouldAcceptIt', () => {
    const guide = fs.readFileSync(
      new URL('../../../../contracts/pictures/heatmap.md', import.meta.url),
      'utf8',
    );
    const file = JSON.parse(/```json\n([\s\S]*?)\n```/.exec(guide)![1]) as {
      kind: string;
      data: unknown;
    };
    expect(file.kind).toBe('heatmap');
    expect(errorsOf(file.data).errors).toEqual([]);
  });

  it('check_WhenTheDataIsValid_ShouldReturnIt', () => {
    expect(errorsOf(valid)).toEqual({ result: valid, errors: [] });
  });

  it('check_WhenTheLimitsAreBroken_ShouldReportEachOne', () => {
    expect(errorsOf({ ...valid, x: ['a'] }).errors).toContain('data.x: at least 2 items');
    expect(errorsOf({ ...valid, x: Array.from({ length: 25 }, () => 'a') }).errors).toContain(
      'data.x: at most 24 items',
    );
    expect(errorsOf({ ...valid, y: Array.from({ length: 11 }, () => 'a') }).errors).toContain(
      'data.y: at most 10 items',
    );
    expect(errorsOf({ ...valid, x: ['a', 'x'.repeat(11)] }).errors).toEqual([
      'data.x[1]: at most 10 characters (got 11)',
    ]);
    expect(errorsOf({ ...valid, y: ['a', 'y'.repeat(21)] }).errors).toEqual([
      'data.y[1]: at most 20 characters (got 21)',
    ]);
    expect(errorsOf({ ...valid, unit: 'u'.repeat(9) }).errors).toEqual([
      'data.unit: at most 8 characters (got 9)',
    ]);
    expect(errorsOf({ ...valid, peak: 'p'.repeat(41) }).errors).toEqual([
      'data.peak: at most 40 characters (got 41)',
    ]);
  });

  it('check_WhenARowHasTheWrongLength_ShouldNameTheRow', () => {
    expect(errorsOf({ ...valid, values: [[1, 2], [3]] }).errors).toEqual([
      'data.values[1]: 1 values, but there are 2 x labels',
    ]);
    expect(errorsOf({ ...valid, values: [[1, 2]] }).errors).toEqual([
      'data.values: 1 rows, but there are 2 y labels',
    ]);
  });

  it('check_WhenARowIsEmptyOrTooLong_ShouldSayHowManyValuesAndHowManyLabels', () => {
    const six = ['a', 'b', 'c', 'd', 'e', 'f'];
    const row = (n: number) => Array.from({ length: n }, () => 1);
    expect(errorsOf({ x: six, y: ['r1', 'r2'], values: [[], row(6)] }).errors).toEqual([
      'data.values[0]: 0 values, but there are 6 x labels',
    ]);
    expect(errorsOf({ x: six, y: ['r1', 'r2'], values: [row(6), row(25)] }).errors).toEqual([
      'data.values[1]: 25 values, but there are 6 x labels',
    ]);
  });

  it('wordsFor_WhenValuesDifferInSize_ShouldWriteEveryOneWithOneUnitAndOneCountOfDecimals', () => {
    const data = {
      ...valid,
      unit: 'visits',
      values: [
        [8, 1410],
        [null, 3],
      ],
    };
    const words = wordsFor(data);
    expect([8, 1410, 3].map(words.plain)).toEqual(['8', '1,410', '3']);
    expect([8, 1410].map(words.say)).toEqual(['8 visits', '1,410 visits']);
    const halves = wordsFor({
      ...valid,
      values: [
        [1250.5, 8],
        [3, 4],
      ],
    });
    expect([1250.5, 8].map(halves.plain)).toEqual(['1,251', '8']);
  });

  it('check_WhenAKeyIsUnknownOrACellIsNotANumber_ShouldReportItsPath', () => {
    expect(errorsOf({ ...valid, extra: 1 }).errors).toEqual(['data.extra: unknown field']);
    expect(
      errorsOf({
        ...valid,
        values: [
          [1, 'x'],
          [3, 4],
        ],
      }).errors,
    ).toHaveLength(1);
  });

  it('peakOf_WhenSeveralCellsShareTheHighest_ShouldTakeTheFirstInReadingOrder', () => {
    expect(
      peakOf([
        [1, 5],
        [5, 2],
      ]),
    ).toEqual({ row: 0, col: 1, tied: 2 });
    expect(
      peakOf([
        [null, null],
        [null, null],
      ]),
    ).toBeUndefined();
  });
});
