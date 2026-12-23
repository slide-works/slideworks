// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createChecker } from '../check';
import { kind, verdictOf } from './before-after';

interface Fs {
  readFileSync(path: URL, encoding: 'utf8'): string;
}
const fs = (
  globalThis as unknown as { process: { getBuiltinModule(id: 'node:fs'): Fs } }
).process.getBuiltinModule('node:fs');

const valid = {
  before: 'Before',
  after: 'After',
  better: 'down',
  rows: [{ label: 'Search', before: 4, after: 2 }],
};

function errorsOf(data: unknown) {
  const c = createChecker();
  const result = kind.check(data, c);
  return { result, errors: c.errors };
}

describe('before-after kind', () => {
  it('check_WhenTheGuideSampleIsChecked_ShouldAcceptIt', () => {
    const guide = fs.readFileSync(
      new URL('../../../../contracts/pictures/before-after.md', import.meta.url),
      'utf8',
    );
    const file = JSON.parse(/```json\n([\s\S]*?)\n```/.exec(guide)![1]) as {
      kind: string;
      data: unknown;
    };
    expect(file.kind).toBe('before-after');
    expect(errorsOf(file.data).errors).toEqual([]);
  });

  it('check_WhenTheDataIsValid_ShouldReturnIt', () => {
    expect(errorsOf(valid)).toEqual({ result: valid, errors: [] });
  });

  it('check_WhenTheLimitsAreBroken_ShouldReportEachOne', () => {
    const { errors } = errorsOf({
      before: 'b'.repeat(17),
      after: 'a'.repeat(17),
      unit: 'u'.repeat(9),
      better: 'sideways',
      rows: [{ label: 'l'.repeat(29), before: 1, after: 2 }],
    });
    expect(errors).toEqual([
      'data.before: at most 16 characters (got 17)',
      'data.after: at most 16 characters (got 17)',
      'data.unit: at most 8 characters (got 9)',
      "data.better: expected one of 'up', 'down' (got 'sideways')",
      'data.rows[0].label: at most 28 characters (got 29)',
    ]);
  });

  it('check_WhenThereAreNoRowsOrTooMany_ShouldRefuseIt', () => {
    expect(errorsOf({ ...valid, rows: [] }).errors).toEqual(['data.rows: at least 1 item']);
    const rows = Array.from({ length: 9 }, () => valid.rows[0]);
    expect(errorsOf({ ...valid, rows }).errors).toEqual(['data.rows: at most 8 items']);
  });

  it('check_WhenAKeyIsUnknownOrAValueIsMissing_ShouldReportItsPath', () => {
    expect(errorsOf({ ...valid, extra: 1 }).errors).toEqual(['data.extra: unknown field']);
    expect(errorsOf({ ...valid, rows: [{ label: 'x', before: 1 }] }).errors).toEqual([
      'data.rows[0].after: required',
    ]);
  });

  it('verdictOf_WhenTheDirectionIsBetter_ShouldCallTheChangeGoodOrBad', () => {
    expect(verdictOf(-3, 'down')).toBe('good');
    expect(verdictOf(3, 'down')).toBe('bad');
    expect(verdictOf(3, 'up')).toBe('good');
    expect(verdictOf(-3, 'up')).toBe('bad');
    expect(verdictOf(0, 'up')).toBe('none');
  });
});
