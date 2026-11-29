import { describe, expect, it } from 'vitest';
import { countText, coveragePills, slideList } from './coverageText';

const none = { missing: 0, stale: 0, missingSlides: [], staleSlides: [] };

describe('coverageText', () => {
  it('slideList_WhenOneSlide_ShouldSaySlide', () => {
    expect(slideList([5])).toBe('slide 5');
  });

  it('slideList_WhenSeveralSlides_ShouldListThem', () => {
    expect(slideList([3, 5])).toBe('slides 3, 5');
  });

  it('slideList_WhenMoreThanFiveSlides_ShouldEndWithAndKMore', () => {
    expect(slideList([1, 2, 3, 4, 5, 6, 7])).toBe('slides 1, 2, 3, 4, 5 and 2 more');
    expect(slideList([1, 2, 3, 4, 5])).toBe('slides 1, 2, 3, 4, 5');
  });

  it('coveragePills_WhenMissing_ShouldShowTheMissingPill', () => {
    expect(coveragePills({ ...none, missing: 1, missingSlides: [5] })).toEqual([
      { kind: 'missing', text: '1 missing · slide 5' },
    ]);
  });

  it('coveragePills_WhenStale_ShouldShowTheOutOfDatePill', () => {
    expect(coveragePills({ ...none, stale: 2, staleSlides: [3, 5] })).toEqual([
      { kind: 'stale', text: '2 out of date · slides 3, 5' },
    ]);
  });

  it('coveragePills_WhenBoth_ShouldShowMissingFirst', () => {
    const pills = coveragePills({
      missing: 1,
      stale: 1,
      missingSlides: [5],
      staleSlides: [3],
    });
    expect(pills.map((pill) => pill.text)).toEqual([
      '1 missing · slide 5',
      '1 out of date · slide 3',
    ]);
  });

  it('coveragePills_WhenNothingMissingOrStale_ShouldBeComplete', () => {
    expect(coveragePills(none)).toEqual([{ kind: 'complete', text: 'complete' }]);
  });

  it('countText_WhenNoLines_ShouldBeZeroOfZero', () => {
    expect(countText({ current: 0, lines: 0 })).toBe('0 of 0');
    expect(countText({ current: 23, lines: 24 })).toBe('23 of 24');
  });
});
