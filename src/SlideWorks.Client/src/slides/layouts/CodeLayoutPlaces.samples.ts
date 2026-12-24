import type { DeckPageView, DeckPlayView } from '../../api/types';
import { deckPage, sampleDeck } from '../../test-support/fixtures/screens';
import type { CodeSlots } from '../slots/code';
import { focused } from './CodeLayout.samples';

// Spec-only: the sample decks with slide 3 made a code slide that has two focus ranges and a callout on the last step,
// so three steps (one per focus, then the callout).
export const CODE_SLIDE_NUMBER = 3;
export const CODE_STEPS = 3;

export const withFocusAndCallout: CodeSlots = {
  ...focused,
  callout: { tone: 'info', text: 'Both reads are cached.', reveal: 'last' },
};

export function playDeckWithCode(): DeckPlayView {
  const view = structuredClone(sampleDeck);
  view.slides = view.slides.map((slide) =>
    slide.number === CODE_SLIDE_NUMBER
      ? { ...slide, layout: 'code', steps: CODE_STEPS, slots: structuredClone(withFocusAndCallout) }
      : slide,
  );
  return view;
}

export function pageDeckWithCode(): DeckPageView {
  const view = structuredClone(deckPage);
  view.slides = view.slides.map((slide) =>
    slide.number === CODE_SLIDE_NUMBER
      ? {
          ...slide,
          layout: 'code',
          headline: withFocusAndCallout.headline,
          steps: CODE_STEPS,
          slots: structuredClone(withFocusAndCallout),
        }
      : slide,
  );
  return view;
}
