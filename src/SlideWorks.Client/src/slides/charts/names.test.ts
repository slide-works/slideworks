import { describe, expect, it } from 'vitest';
import { lineWidth, namesMargin, nameHeight, wrapName } from './names';

describe('wrapName', () => {
  it('keeps a short name on one line', () => {
    expect(wrapName('Target')).toEqual(['Target']);
  });

  it('breaks a long name at spaces', () => {
    expect(wrapName('Median lead time for changes')).toEqual(['Median lead time', 'for changes']);
  });

  it('breaks a word longer than a line', () => {
    expect(wrapName('Internationalisation')).toEqual(['Internationalisa', 'tion']);
    expect(wrapName('W'.repeat(30))).toEqual(['W'.repeat(16), 'W'.repeat(14)]);
  });
});

describe('namesMargin', () => {
  it('grows with the longest line and with a swatch', () => {
    expect(namesMargin(['Target'], 0)).toBeLessThan(namesMargin(['Median lead time'], 0));
    expect(namesMargin(['Target'], 24)).toBeGreaterThan(namesMargin(['Target'], 0));
  });

  it('is as tall as the name with most lines', () => {
    expect(nameHeight(['A', 'Median lead time for changes'])).toBeGreaterThan(nameHeight(['A']));
  });
});

describe('lineWidth', () => {
  it('counts wide capitals wider than narrow letters', () => {
    expect(lineWidth('WWWWWWWW')).toBeGreaterThan(lineWidth('iiiiiiii') * 2);
    expect(lineWidth('WWWWWWWW')).toBeGreaterThanOrEqual(8);
  });
});
