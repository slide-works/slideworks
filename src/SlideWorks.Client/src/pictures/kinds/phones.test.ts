// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createChecker } from '../check';
import { kind } from './phones';
import { layoutPhones } from './phones/layout';
import { fitImage } from './screens/fitImage';
import { sampleOf } from './screens/guide.helpers';
import { linesOf } from './screens/words';

const screen = { image: 'a.png', alt: 'A screen' };

function check(data: unknown) {
  const c = createChecker();
  const result = kind.check(data, c);
  return { result, errors: c.errors };
}

describe('phones kind', () => {
  it('check_WhenTheGuideSampleIsChecked_ShouldAcceptIt', () => {
    const file = sampleOf('phones');
    expect(file.kind).toBe('phones');
    expect(check(file.data).errors).toEqual([]);
  });

  it('check_WhenEveryLimitIsReached_ShouldAcceptIt', () => {
    const full = { image: 'a.webp', alt: 'a'.repeat(160), caption: 'c'.repeat(32) };
    expect(check({ screens: [full, full, full], highlight: 3 }).errors).toEqual([]);
  });

  it('check_WhenTheLimitsAreBroken_ShouldReportEachOneAtItsPath', () => {
    const { result, errors } = check({
      screens: [{ image: 'a.gif', alt: 'a'.repeat(161), caption: 'c'.repeat(33) }],
      highlight: 4,
    });
    expect(result).toBeUndefined();
    expect(errors).toEqual([
      'data.screens[0].image: expected an image file name (png, jpg, jpeg or webp, no folder)',
      'data.screens[0].alt: at most 160 characters (got 161)',
      'data.screens[0].caption: at most 32 characters (got 33)',
      'data.highlight: at most 3',
    ]);
  });

  it('check_WhenThereAreNoScreensOrFourOfThem_ShouldRefuseTheList', () => {
    expect(check({ screens: [] }).errors).toEqual(['data.screens: at least 1 item']);
    expect(check({ screens: [screen, screen, screen, screen] }).errors).toEqual([
      'data.screens: at most 3 items',
    ]);
  });

  it('check_WhenHighlightIsPastTheNumberOfScreens_ShouldRefuseItAtItsPath', () => {
    expect(check({ screens: [screen, screen], highlight: 3 }).errors).toEqual([
      'data.highlight: at most 2 (the number of screens)',
    ]);
    expect(check({ screens: [screen, screen], highlight: 2 }).errors).toEqual([]);
    expect(check({ screens: [screen], highlight: 0 }).errors).toEqual([
      'data.highlight: at least 1',
    ]);
  });

  it('check_WhenAKeyIsUnknown_ShouldNameIt', () => {
    expect(check({ screens: [screen], frame: 'x' }).errors).toEqual(['data.frame: unknown field']);
    expect(check({ screens: [{ ...screen, notch: true }] }).errors).toEqual([
      'data.screens[0].notch: unknown field',
    ]);
  });
});

describe('layoutPhones', () => {
  const natural = { width: 1170, height: 2532 };

  it('layoutPhones_WhenThereAreThreePhonesInTheTightestSlot_ShouldFitThemAndTheirCaptions', () => {
    const layout = layoutPhones({
      width: 820,
      height: 620,
      captions: ['x'.repeat(32), undefined, '日'.repeat(32)],
      naturals: [natural, natural, natural],
    });
    expect(layout.phone.height + layout.caption + 48).toBeLessThanOrEqual(620);
    expect(layout.phone.width * 3 + 48).toBeLessThanOrEqual(820);
  });

  it('layoutPhones_WhenAScreenshotIsTheWrongShape_ShouldFitItWholeInsideTheScreen', () => {
    const layout = layoutPhones({
      width: 1680,
      height: 580,
      captions: [],
      naturals: [{ width: 4000, height: 1000 }],
    });
    const [image] = layout.images;
    expect(image!.width).toBeLessThanOrEqual(layout.screen.width);
    expect(image!.width / image!.height).toBeCloseTo(4, 1);
  });

  it('layoutPhones_WhenCaptionsAreLong_ShouldReserveRoomForTheLongest', () => {
    const base = { width: 936, height: 580, naturals: [natural, natural, natural] };
    const short = layoutPhones({ ...base, captions: ['a', 'b', 'c'] });
    const long = layoutPhones({ ...base, captions: ['a', 'b', '日'.repeat(32)] });
    expect(long.caption).toBeGreaterThan(short.caption);
    expect(long.phone.height).toBeLessThan(short.phone.height);
  });
});

describe('fitImage', () => {
  it('fitImage_WhenTheBoxIsLarger_ShouldNotDrawMoreThanHalfOfItsPixels', () => {
    expect(fitImage({ width: 300, height: 200 }, { width: 2000, height: 2000 })).toEqual({
      width: 150,
      height: 100,
    });
  });

  it('fitImage_WhenTheBoxIsSmaller_ShouldKeepTheShape', () => {
    expect(fitImage({ width: 2000, height: 1000 }, { width: 400, height: 400 })).toEqual({
      width: 400,
      height: 200,
    });
  });
});

describe('linesOf', () => {
  it('linesOf_WhenAWordIsLongerThanTheLine_ShouldBreakItAnywhere', () => {
    expect(linesOf('x'.repeat(100), 20, 200)).toBeGreaterThan(5);
  });

  it('linesOf_WhenTheTextIsJapanese_ShouldTakeAWholeEmPerCharacter', () => {
    expect(linesOf('日'.repeat(10), 20, 100)).toBe(2);
  });
});
