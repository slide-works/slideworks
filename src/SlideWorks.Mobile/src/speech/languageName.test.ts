import { afterEach, describe, expect, it, vi } from 'vitest';
import { languageName } from './languageName';

describe('languageName', () => {
  it('languageName_WhenThai_ShouldNameItInThai', () => {
    expect(languageName('th')).toBe('ไทย');
  });

  // Node's ICU names an unknown code by the code itself, which is not a name: the code stands in as it is.
  it('languageName_WhenCodeIsUnknown_ShouldReturnTheCode', () => {
    expect(languageName('zz')).toBe('zz');
  });

  it('languageName_WhenCodeIsNotALanguageTag_ShouldReturnTheCode', () => {
    expect(languageName('not a code')).toBe('not a code');
  });

  describe('without Intl.DisplayNames', () => {
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it.each([
      ['en', 'English'],
      ['th', 'ไทย'],
      ['ja', '日本語'],
      ['zh', '中文'],
      ['ko', '한국어'],
      ['vi', 'Tiếng Việt'],
      ['id', 'Bahasa Indonesia'],
      ['es', 'Español'],
      ['fr', 'Français'],
      ['de', 'Deutsch'],
    ])('languageName_WhenIntlIsMissingFor_%s_ShouldUseTheOwnNameTable', (code, name) => {
      vi.stubGlobal('Intl', {});

      expect(languageName(code)).toBe(name);
    });

    it('languageName_WhenIntlAnswersWithTheCode_ShouldUseTheOwnNameTable', () => {
      vi.stubGlobal('Intl', {
        DisplayNames: class {
          of(code: string) {
            return code;
          }
        },
      });

      expect(languageName('en')).toBe('English');
    });

    it('languageName_WhenIntlIsMissingAndCodeIsUnknown_ShouldReturnTheCode', () => {
      vi.stubGlobal('Intl', {});

      expect(languageName('zz')).toBe('zz');
    });

    it('languageName_WhenDisplayNamesThrows_ShouldUseTheOwnNameTable', () => {
      vi.stubGlobal('Intl', {
        DisplayNames: class {
          constructor() {
            throw new RangeError('no data');
          }
        },
      });

      expect(languageName('th')).toBe('ไทย');
    });
  });
});
