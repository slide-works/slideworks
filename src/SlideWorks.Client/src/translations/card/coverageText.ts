import type { TranslationLanguageView } from './translationsView';

// The texts on a language row of the Translations card (SW-886 K7), as pure functions of the row's view.

const LISTED_SLIDES = 5;

// "slide 5", "slides 3, 5", and past five slides "slides 1, 2, 3, 4, 5 and 2 more".
export function slideList(slides: readonly number[]): string {
  if (slides.length === 1) return `slide ${slides[0]}`;
  const shown = slides.slice(0, LISTED_SLIDES).join(', ');
  const more = slides.length - LISTED_SLIDES;
  return more > 0 ? `slides ${shown} and ${more} more` : `slides ${shown}`;
}

// "{current} of {lines}", such as "23 of 24"; "0 of 0" for a language with no lines.
export function countText(language: Pick<TranslationLanguageView, 'current' | 'lines'>): string {
  return `${language.current} of ${language.lines}`;
}

export type CoveragePill = { kind: 'complete' | 'missing' | 'stale'; text: string };

// The row's status pills: "complete" when nothing is missing or out of date, otherwise "{n} missing · slide 5" first and
// "{n} out of date · slide 3" second, each only when there is one.
export function coveragePills(
  language: Pick<TranslationLanguageView, 'missing' | 'stale' | 'missingSlides' | 'staleSlides'>,
): CoveragePill[] {
  const pills: CoveragePill[] = [];
  if (language.missing > 0)
    pills.push({
      kind: 'missing',
      text: `${language.missing} missing · ${slideList(language.missingSlides)}`,
    });
  if (language.stale > 0)
    pills.push({
      kind: 'stale',
      text: `${language.stale} out of date · ${slideList(language.staleSlides)}`,
    });
  return pills.length === 0 ? [{ kind: 'complete', text: 'complete' }] : pills;
}
