import { describe, expect, test } from 'vitest';
import { clockText, lengthText } from './clockText';

describe('clockText', () => {
  test.each([
    [1500, '25:00'],
    [47, '0:47'],
    [0, '0:00'],
    [3599, '59:59'],
    [3600, '1:00:00'],
    [5100, '1:25:00'],
  ])('ClockText_When_%i_Seconds_ShouldRead_%s', (seconds, expected) => {
    expect(clockText(seconds)).toBe(expected);
  });

  test.each([
    [1_500_000, '25 min'],
    [90_000, '1 min 30 s'],
    [30_000, '30 s'],
    [5_400_000, '1 h 30 min'],
    [3_600_000, '1 h'],
    [3_630_000, '1 h 30 s'],
    [59_001, '1 min'],
    [0, '0 s'],
  ])('LengthText_When_%i_Ms_ShouldRead_%s', (ms, expected) => {
    expect(lengthText(ms)).toBe(expected);
  });
});
