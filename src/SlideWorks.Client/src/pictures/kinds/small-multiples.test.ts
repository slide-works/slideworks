// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createChecker } from '../check';
import { averageOf, kind, meanOf, scaleOf } from './small-multiples';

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
});
