// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { valueWriter } from './valueWriter';

const all = (values: number[], unit?: string, signed = false) => {
  const writer = valueWriter(values, unit);
  return values.map((v) => writer.write(v, { signed }));
};

describe('valueWriter', () => {
  it('check_WhenSignedPoints_ShouldWriteEveryValueWithTheSameDecimals', () => {
    expect(valueWriter([2, 2.6, 0.3], 'pts').decimals).toBe(1);
    expect(all([2, 2.6, 0.3], 'pts', true)).toEqual(['+2.0 pts', '+2.6 pts', '+0.3 pts']);
  });

  it('check_WhenBelowZeroOrZero_ShouldWriteARealMinusAndNoSignOnZero', () => {
    expect(all([-0.9, 0, 1.5], undefined, true)).toEqual(['\u22120.9', '0.0', '+1.5']);
  });

  it('check_WhenNotSigned_ShouldPutNoPlus', () => {
    expect(all([2.5, -1])).toEqual(['2.5', '\u22121.0']);
  });

  it('check_WhenASmallNumberStandsBesideALargerOne_ShouldNotWriteItAsZero', () => {
    expect(all([0.004, 2.7])).toEqual(['0.004', '2.700']);
    expect(all([0.000004, 2.7])).toEqual(['0.000004', '2.700000']);
  });

  it('check_WhenTheUnitIsACurrencyAPercentAWordOrNone_ShouldPutItWhereItBelongs', () => {
    expect(all([-12, 12], '$', true)).toEqual(['\u2212$12', '+$12']);
    expect(all([12], '%')).toEqual(['12%']);
    expect(all([12], 'min')).toEqual(['12 min']);
    expect(all([12])).toEqual(['12']);
  });

  it('check_WhenTheUnitIsLeftOff_ShouldWriteTheNumberAlone', () => {
    const writer = valueWriter([-3, 5], 'min');
    expect(writer.write(5, { unit: false, signed: true })).toBe('+5');
    expect(writer.write(-3, { unit: false })).toBe('\u22123');
  });

  it('check_WhenMillions_ShouldScaleThemAll', () => {
    expect(all([1_240_000, 1_260_000])).toEqual(['1.24M', '1.26M']);
    expect(all([0, 12_000, 25_000])).toEqual(['0', '12K', '25K']);
  });

  it('check_WhenFloatingPointNoise_ShouldTakeItOff', () => {
    expect(all([0.1 + 0.2])).toEqual(['0.3']);
  });

  it('check_WhenThereAreNoValues_ShouldStillWrite', () => {
    const writer = valueWriter([]);
    expect(writer.decimals).toBe(0);
    expect(writer.write(0)).toBe('0');
  });
});
