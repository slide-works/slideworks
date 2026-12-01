import { describe, expect, it } from 'vitest';
import { languageName } from './languageName';

describe('languageName', () => {
  it('languageName_WhenThai_ShouldNameItInThai', () => {
    expect(languageName('th')).toBe('ไทย');
  });

  // Node's ICU names an unknown code by the code itself, so it comes back capitalised.
  it('languageName_WhenCodeIsUnknown_ShouldReturnTheCode', () => {
    expect(languageName('zz')).toBe('Zz');
  });

  it('languageName_WhenCodeIsNotALanguageTag_ShouldReturnTheCode', () => {
    expect(languageName('not a code')).toBe('not a code');
  });
});
