// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createChecker } from '../check';
import { kind } from './box-plot';

interface Fs {
  readFileSync(path: URL, encoding: 'utf8'): string;
}
const fs = (
  globalThis as unknown as { process: { getBuiltinModule(id: 'node:fs'): Fs } }
).process.getBuiltinModule('node:fs');

function errorsOf(data: unknown) {
  const c = createChecker();
  const result = kind.check(data, c);
  return { result, errors: c.errors };
}

const row = { label: 'Search', n: 10, p5: 2, p25: 4, p50: 6, p75: 9, p95: 14 };
const valid = { of: 'builds', rows: [row] };
const withRow = (fields: object) => errorsOf({ ...valid, rows: [{ ...row, ...fields }] }).errors;
const fall = 'p5, p25, p50, p75 and p95 must not fall';

describe('box-plot kind', () => {
  it('check_WhenTheGuideSampleIsChecked_ShouldAcceptIt', () => {
    const guide = fs.readFileSync(
      new URL('../../../../contracts/pictures/box-plot.md', import.meta.url),
      'utf8',
    );
    const file = JSON.parse(/```json\n([\s\S]*?)\n```/.exec(guide)![1]!) as {
      kind: string;
      data: unknown;
    };
    expect(file.kind).toBe('box-plot');
    expect(errorsOf(file.data).errors).toEqual([]);
  });

  it('check_WhenTheDataIsValid_ShouldReturnIt', () => {
    expect(errorsOf(valid)).toEqual({ result: valid, errors: [] });
  });

  it('check_WhenTheValuesAreAtTheirLimits_ShouldAcceptThem', () => {
    const data = {
      unit: 'u'.repeat(8),
      of: 'o'.repeat(16),
      rows: [{ ...row, label: 'l'.repeat(28), n: 1, p5: -1e12, p95: 1e12 }],
      compare: { name: 'c'.repeat(16), value: 10 },
    };
    expect(errorsOf(data).errors).toEqual([]);
  });

  it('check_WhenTheLimitsAreBroken_ShouldReportEachOne', () => {
    const { errors } = errorsOf({
      unit: 'u'.repeat(9),
      of: 'o'.repeat(17),
      rows: [{ ...row, label: 'l'.repeat(29), n: 0, p5: -2e12, p95: 2e12 }],
      compare: { name: 'c'.repeat(17), value: '10' },
    });
    expect(errors).toEqual([
      'data.unit: at most 8 characters (got 9)',
      'data.of: at most 16 characters (got 17)',
      'data.rows[0].label: at most 28 characters (got 29)',
      'data.rows[0].n: at least 1',
      'data.rows[0].p5: at least -1000000000000',
      'data.rows[0].p95: at most 1000000000000',
      'data.compare.name: at most 16 characters (got 17)',
      'data.compare.value: expected a number',
    ]);
    expect(withRow({ n: 1.5 })).toEqual(['data.rows[0].n: expected a whole number']);
  });

  it('check_WhenTheCompareValueIsAtOrPastItsLimits_ShouldAcceptOrRefuseIt', () => {
    const compare = (value: number) =>
      errorsOf({ ...valid, compare: { name: 'Target', value } }).errors;
    expect(compare(-1e12)).toEqual([]);
    expect(compare(1e12)).toEqual([]);
    expect(compare(-1000000000001)).toEqual(['data.compare.value: at least -1000000000000']);
    expect(compare(1000000000001)).toEqual(['data.compare.value: at most 1000000000000']);
  });

  it('check_WhenThereAreNoRowsOrTooMany_ShouldRefuseIt', () => {
    const rows = (count: number) => Array.from({ length: count }, () => row);
    expect(errorsOf({ ...valid, rows: [] }).errors).toEqual(['data.rows: at least 1 item']);
    expect(errorsOf({ ...valid, rows: rows(8) }).errors).toEqual([]);
    expect(errorsOf({ ...valid, rows: rows(9) }).errors).toEqual(['data.rows: at most 8 items']);
  });

  it('check_WhenThePercentilesAreEqual_ShouldAcceptThem', () => {
    expect(withRow({ p5: 3, p25: 3, p50: 3, p75: 3, p95: 3 })).toEqual([]);
  });

  it('check_WhenAPercentileFalls_ShouldNameTheFirstPair', () => {
    expect(withRow({ p5: 5 })).toEqual([`data.rows[0]: ${fall} (p5 is 5, p25 is 4)`]);
    expect(withRow({ p50: 12 })).toEqual([`data.rows[0]: ${fall} (p50 is 12, p75 is 9)`]);
    expect(withRow({ p95: 1 })).toEqual([`data.rows[0]: ${fall} (p75 is 9, p95 is 1)`]);
    expect(withRow({ p25: 1, p75: 1 })).toEqual([`data.rows[0]: ${fall} (p5 is 2, p25 is 1)`]);
  });

  it('check_WhenTwoRowsAreHighlighted_ShouldRefuseIt', () => {
    const marked = { ...row, highlight: true };
    expect(errorsOf({ ...valid, rows: [marked, row] }).errors).toEqual([]);
    expect(errorsOf({ ...valid, rows: [marked, marked] }).errors).toEqual([
      'data.rows: at most one row can be highlighted',
    ]);
  });

  it('check_WhenThereAreSeveralFaults_ShouldReportEachOne', () => {
    const { result, errors } = errorsOf({
      rows: [{ ...row, highlight: true, p50: 12 }, { label: 'Web' }, { ...row, highlight: true }],
    });
    expect(result).toBeUndefined();
    expect(errors).toEqual([
      'data.of: required',
      `data.rows[0]: ${fall} (p50 is 12, p75 is 9)`,
      'data.rows[1].n: required',
      'data.rows[1].p5: required',
      'data.rows[1].p25: required',
      'data.rows[1].p50: required',
      'data.rows[1].p75: required',
      'data.rows[1].p95: required',
      'data.rows: at most one row can be highlighted',
    ]);
  });
});
