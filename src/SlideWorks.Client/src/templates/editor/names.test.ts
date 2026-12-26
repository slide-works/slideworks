import { describe, expect, it } from 'vitest';
import { colourName, faceOfFileName, pairSentence } from './names';

describe('faceOfFileName', () => {
  it.each([
    ['Northwind-Regular.woff2', '400', 'normal'],
    ['Northwind-SemiBoldItalic.woff2', '600', 'italic'],
    ['Northwind-ExtraBold.woff2', '800', 'normal'],
    ['northwind-sans-700.woff2', '700', 'normal'],
    ['inter_extra_light.woff2', '200', 'normal'],
    ['BlackHanSans-Regular.woff2', '400', 'normal'],
    ['Inter-SemiBoldItalic.woff2', '600', 'italic'],
    ['Roboto-Black.woff2', '900', 'normal'],
    ['Open Sans Semi Bold Italic.woff2', '600', 'italic'],
    ['Roboto-Bold-Italic.woff2', '700', 'italic'],
    ['Lobster.woff2', '400', 'normal'],
  ])('reads %s', (file, weight, style) => {
    expect(faceOfFileName(file)).toEqual({ weight, style });
  });
});

describe('the words for token names', () => {
  it('names a colour', () => {
    expect([colourName('dd'), colourName('accent-dark')]).toEqual(['Deep dives', 'Accent dark']);
  });

  it('says a failing pair in words and leaves other details alone', () => {
    expect(pairSentence('deep-dive-pill needs 4.5:1; these colours give 3.1:1.')).toBe(
      'Deep-dive pill needs 4.5:1; these colours give 3.1:1.',
    );
    expect(pairSentence('All pairs pass')).toBe('All pairs pass');
  });
});
