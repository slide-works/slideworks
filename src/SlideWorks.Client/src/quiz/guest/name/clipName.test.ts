import { describe, expect, test } from 'vitest';
import { clipName } from './clipName';

describe('clipName', () => {
  test('ClipName_WhenTheNameFits_ShouldKeepIt', () => {
    expect(clipName('Ploy ')).toBe('Ploy ');
  });

  test('ClipName_WhenPastTwentyCharacters_ShouldCutToTwenty', () => {
    expect(clipName('a'.repeat(200))).toBe('a'.repeat(20));
  });

  test('ClipName_WhenThaiMarksMakeMoreThanTwentyUnits_ShouldKeepTwentyCharacters', () => {
    // A consonant with a vowel and a tone mark: one character, three units.
    const name = 'กี่'.repeat(20);

    expect(clipName(`${name}กี่`)).toBe(name);
  });

  test('ClipName_WhenOverEightyUnits_ShouldCutBetweenCharacters', () => {
    const family = '👨‍👩‍👧';

    const clipped = clipName(family.repeat(20));

    expect(clipped).toBe(family.repeat(10));
  });
});
