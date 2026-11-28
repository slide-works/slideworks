import { expect, test } from 'vitest';
import { translationsSample } from '../../test-support/fixtures/translationsView';

test('translations.json parses as TranslationsView', () => {
  expect(Object.keys(translationsSample).sort()).toEqual(['enabled', 'languages', 'primary']);
  expect(translationsSample.enabled).toBe(true);
  expect(translationsSample.primary).toBe('en');
  expect(
    translationsSample.languages.map((l) => [
      l.code,
      l.current,
      l.lines,
      l.missingSlides,
      l.staleSlides,
    ]),
  ).toEqual([
    ['th', 24, 24, [], []],
    ['ja', 23, 24, [5], []],
    ['es', 23, 24, [], [3]],
  ]);
  for (const language of translationsSample.languages) {
    expect(Object.keys(language).sort()).toEqual([
      'code',
      'current',
      'englishName',
      'lines',
      'missing',
      'missingSlides',
      'name',
      'previewUrl',
      'stale',
      'staleSlides',
    ]);
    expect(language.previewUrl).toBe(`/d/7Kq2xYp9LmQa/ship-smaller?language=${language.code}`);
  }
});
