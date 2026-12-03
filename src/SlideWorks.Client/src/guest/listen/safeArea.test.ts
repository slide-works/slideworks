import { describe, expect, it } from 'vitest';
import { railSide } from './safeArea';

describe('railSide', () => {
  it('railSide_WhenInsetsDiffer_ShouldPutRailAwayFromTheLargerInsetWhateverTheAngle', () => {
    expect(railSide({ left: 47, right: 0 }, 270)).toBe('right');
    expect(railSide({ left: 0, right: 47 }, 90)).toBe('left');
  });

  it('railSide_WhenInsetsAreZeroAndAngleIs90_ShouldGoRight', () => {
    expect(railSide({ left: 0, right: 0 }, 90)).toBe('right');
  });

  it('railSide_WhenInsetsAreZeroAndAngleIs270OrMinus90_ShouldGoLeft', () => {
    expect(railSide({ left: 0, right: 0 }, 270)).toBe('left');
    expect(railSide({ left: 0, right: 0 }, -90)).toBe('left');
  });

  it('railSide_WhenInsetsAreZeroAndAngleUnknown_ShouldKeepTheRightDefault', () => {
    expect(railSide({ left: 0, right: 0 }, undefined)).toBe('right');
    expect(railSide({ left: 0, right: 0 }, 0)).toBe('right');
  });
});
