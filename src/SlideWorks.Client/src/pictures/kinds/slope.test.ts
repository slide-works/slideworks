// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createChecker } from '../check';
import { kind } from './slope';

interface Fs {
  readFileSync(path: URL, encoding: 'utf8'): string;
}
const fs = (
  globalThis as unknown as { process: { getBuiltinModule(id: 'node:fs'): Fs } }
).process.getBuiltinModule('node:fs');

const rows = [
  { label: 'One', from: 1, to: 2 },
  { label: 'Two', from: 3, to: 1 },
];
const valid = { from: 'Jan', to: 'Dec', rows };

function errorsOf(data: unknown) {
  const c = createChecker();
  const result = kind.check(data, c);
  return { result, errors: c.errors };
}

describe('slope kind', () => {
  it('check_WhenTheGuideSampleIsChecked_ShouldAcceptIt', () => {
    const guide = fs.readFileSync(
      new URL('../../../../contracts/pictures/slope.md', import.meta.url),
      'utf8',
    );
    const file = JSON.parse(/```json\n([\s\S]*?)\n```/.exec(guide)![1]) as {
      kind: string;
      data: unknown;
    };
    expect(file.kind).toBe('slope');
    expect(errorsOf(file.data).errors).toEqual([]);
  });

  it('check_WhenTheDataIsValid_ShouldReturnIt', () => {
    expect(errorsOf(valid)).toEqual({ result: valid, errors: [] });
  });

  it('check_WhenTheLimitsAreBroken_ShouldReportEachOne', () => {
    expect(
      errorsOf({ from: 'f'.repeat(17), to: 't'.repeat(17), unit: 'u'.repeat(9), rows }).errors,
    ).toEqual([
      'data.from: at most 16 characters (got 17)',
      'data.to: at most 16 characters (got 17)',
      'data.unit: at most 8 characters (got 9)',
    ]);
    expect(errorsOf({ ...valid, rows: [rows[0]] }).errors).toEqual(['data.rows: at least 2 items']);
    expect(errorsOf({ ...valid, rows: Array.from({ length: 9 }, () => rows[0]) }).errors).toEqual([
      'data.rows: at most 8 items',
    ]);
    expect(
      errorsOf({ ...valid, rows: [rows[0], { ...rows[1], label: 'l'.repeat(25) }] }).errors,
    ).toEqual(['data.rows[1].label: at most 24 characters (got 25)']);
  });

  it('check_WhenTwoRowsAreHighlighted_ShouldRefuseIt', () => {
    expect(
      errorsOf({ ...valid, rows: rows.map((r) => ({ ...r, highlight: true })) }).errors,
    ).toEqual(['data.rows: at most one row can be highlighted']);
  });

  it('check_WhenAKeyIsUnknownOrAValueIsMissing_ShouldReportItsPath', () => {
    expect(errorsOf({ ...valid, extra: 1 }).errors).toEqual(['data.extra: unknown field']);
    expect(errorsOf({ ...valid, rows: [rows[0], { label: 'x', from: 1 }] }).errors).toEqual([
      'data.rows[1].to: required',
    ]);
  });
});
