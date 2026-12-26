// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createChecker } from '../check';
import { kind } from './confidence-interval';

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

const row = { label: 'Phone', n: 16400, effect: 2.6, low: 1.7, high: 3.5 };
const valid = { of: 'people', period: '14 days', better: 'up', rows: [row] };
const withRow = (fields: object) => errorsOf({ ...valid, rows: [{ ...row, ...fields }] }).errors;

describe('confidence-interval kind', () => {
  it('check_WhenTheGuideSampleIsChecked_ShouldAcceptIt', () => {
    const guide = fs.readFileSync(
      new URL('../../../../contracts/pictures/confidence-interval.md', import.meta.url),
      'utf8',
    );
    const file = JSON.parse(/```json\n([\s\S]*?)\n```/.exec(guide)![1]!) as {
      kind: string;
      data: unknown;
    };
    expect(file.kind).toBe('confidence-interval');
    expect(errorsOf(file.data).errors).toEqual([]);
  });

  it('check_WhenTheDataIsValid_ShouldReturnIt', () => {
    expect(errorsOf(valid)).toEqual({ result: valid, errors: [] });
  });

  it('check_WhenTheValuesAreAtTheirLimits_ShouldAcceptThem', () => {
    const data = {
      unit: 'u'.repeat(8),
      of: 'o'.repeat(16),
      period: 'p'.repeat(24),
      level: 50,
      better: 'down',
      rows: [{ label: 'l'.repeat(28), n: 1, effect: 0, low: -1e12, high: 1e12 }],
    };
    expect(errorsOf(data).errors).toEqual([]);
    expect(errorsOf({ ...data, level: 99.9 }).errors).toEqual([]);
  });

  it('check_WhenTheLimitsAreBroken_ShouldReportEachOne', () => {
    const { errors } = errorsOf({
      unit: 'u'.repeat(9),
      of: 'o'.repeat(17),
      period: 'p'.repeat(25),
      level: 49.9,
      better: 'sideways',
      rows: [{ label: 'l'.repeat(29), n: 0, effect: 0, low: -2e12, high: 2e12 }],
    });
    expect(errors).toEqual([
      'data.unit: at most 8 characters (got 9)',
      'data.of: at most 16 characters (got 17)',
      'data.period: at most 24 characters (got 25)',
      'data.level: at least 50',
      "data.better: expected one of 'up', 'down' (got 'sideways')",
      'data.rows[0].label: at most 28 characters (got 29)',
      'data.rows[0].n: at least 1',
      'data.rows[0].low: at least -1000000000000',
      'data.rows[0].high: at most 1000000000000',
    ]);
    expect(errorsOf({ ...valid, level: 100 }).errors).toEqual(['data.level: at most 99.9']);
  });

  it('check_WhenThereAreNoRowsOrTooMany_ShouldRefuseIt', () => {
    const rows = (count: number) => Array.from({ length: count }, () => row);
    expect(errorsOf({ ...valid, rows: [] }).errors).toEqual(['data.rows: at least 1 item']);
    expect(errorsOf({ ...valid, rows: rows(8) }).errors).toEqual([]);
    expect(errorsOf({ ...valid, rows: rows(9) }).errors).toEqual(['data.rows: at most 8 items']);
  });

  it('check_WhenLowIsNotBelowHigh_ShouldRefuseIt', () => {
    expect(withRow({ low: 3.5, high: 1.7 })).toEqual([
      'data.rows[0]: low must be below high (low is 3.5, high is 1.7)',
    ]);
    expect(withRow({ effect: 2, low: 2, high: 2 })).toEqual([
      'data.rows[0]: low must be below high (low is 2, high is 2)',
    ]);
  });

  it('check_WhenTheEffectIsOnAnEnd_ShouldAcceptIt', () => {
    expect(withRow({ effect: 1.7 })).toEqual([]);
    expect(withRow({ effect: 3.5 })).toEqual([]);
  });

  it('check_WhenTheEffectIsOutside_ShouldRefuseIt', () => {
    const outside = (effect: number) =>
      `data.rows[0]: effect must lie between low and high (effect is ${effect}, low is 1.7, high is 3.5)`;
    expect(withRow({ effect: 4 })).toEqual([outside(4)]);
    expect(withRow({ effect: 1.6 })).toEqual([outside(1.6)]);
  });

  it('check_WhenThereAreSeveralFaults_ShouldReportEachOne', () => {
    const { result, errors } = errorsOf({
      of: 'people',
      better: 'up',
      rows: [{ ...row, effect: 4 }, { label: 'Web' }],
    });
    expect(result).toBeUndefined();
    expect(errors).toEqual([
      'data.period: required',
      'data.rows[0]: effect must lie between low and high (effect is 4, low is 1.7, high is 3.5)',
      'data.rows[1].n: required',
      'data.rows[1].effect: required',
      'data.rows[1].low: required',
      'data.rows[1].high: required',
    ]);
  });

  const zeroMessage = (field: string, value: string) =>
    `data.rows[0].${field}: ${value} would be written as 0 in this picture. Send every row in a smaller unit, or give this row its own picture`;

  it('check_WhenANumberThatIsNot0WouldBeWrittenAs0_ShouldRefuseItAndNameTheField', () => {
    expect(withRow({ effect: 4e-7, low: -1, high: 1 })).toEqual([zeroMessage('effect', '4e-7')]);
    expect(withRow({ effect: 1, low: 4e-7, high: 2 })).toEqual([zeroMessage('low', '4e-7')]);
    expect(withRow({ effect: -1, low: -2, high: -4e-7 })).toEqual([zeroMessage('high', '-4e-7')]);
    expect(withRow({ effect: 1, low: 4.9e-7, high: 2 })).toEqual([zeroMessage('low', '4.9e-7')]);
  });

  it('check_WhenASmallNumberIsStillWritten_ShouldAcceptIt', () => {
    expect(withRow({ effect: 5e-7, low: -1, high: 1 })).toEqual([]);
    expect(withRow({ effect: 1, low: 5e-7, high: 2 })).toEqual([]);
    expect(withRow({ effect: -1, low: -2, high: -5.1e-7 })).toEqual([]);
    expect(withRow({ effect: 0, low: 0, high: 2 })).toEqual([]);
  });

  it('check_WhenASmallNumberIsBesideAVeryLargeOne_ShouldGoByWhatThePictureWrites', () => {
    // A number this small keeps the picture from writing millions, so 0.1 is written as 0.1.
    expect(withRow({ effect: 1, low: 0.1, high: 2_000_000 })).toEqual([]);
    expect(withRow({ effect: 1, low: 4e-7, high: 2_000_000 })).toEqual([
      zeroMessage('low', '4e-7'),
    ]);
  });

  it('check_WhenAFileHasOtherFaultsToo_ShouldReportTheNumberBesideThem', () => {
    const small = { ...row, effect: 1, low: 4e-7, high: 2 };
    expect(
      errorsOf({ ...valid, period: undefined, rows: [small, null, { low: 'x' }] }).errors,
    ).toEqual(expect.arrayContaining(['data.period: required', zeroMessage('low', '4e-7')]));
    for (const rows of [undefined, 'rows', [], [null], [{ ...row, low: undefined }]])
      expect(errorsOf({ ...valid, rows }).errors).not.toEqual([]);
  });
});
