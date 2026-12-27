import sampleDeckJson from '@contracts/sample-deck.json' with { type: 'json' };
import { useMemo } from 'react';
import type { DeckPlayView } from '../../api/types';
import { LookPreview } from '../../look/LookPreview';
import type { RenderableSlide } from '../../slides/SlideRenderer';
import { TEMPLATES_TEST_IDS } from '../testIds';
import type { TemplateEditorView } from '../types';
import { BASE_PALETTE } from './basePalette';
import { useDraftLook } from './useDraftLook';

const sampleDeck = sampleDeckJson as DeckPlayView;

// A title, a light content slide and a dark divider, in the order a deck shows them.
const PREVIEW_NUMBERS = [1, 3, 2];
// No slide carries a stamp of its own, so a title slide is stamped only when the template's
// draft stamp setting says so.
export const PREVIEW_SLIDES = PREVIEW_NUMBERS.map((number): RenderableSlide => {
  const slide = sampleDeck.slides.find((candidate) => candidate.number === number);
  if (!slide) throw new Error(`No slide ${number} in sample-deck.json`);
  if (slide.layout !== 'title') return slide;
  return { ...slide, slots: { ...slide.slots, stamp: undefined } };
});

export { BASE_PALETTE };

// The editor's live preview: sample slides drawn by the real slide renderer in the look the
// draft's manifest describes, then one for each of its custom layouts. `draft` is what is on
// screen, so a field that was just changed is already in it.
export function EditorPreview({
  draft,
  saved = draft,
}: {
  draft: TemplateEditorView;
  // The draft as the server holds it: it compiles the custom layouts, so they are read for this.
  saved?: TemplateEditorView;
}) {
  const { look, layouts } = useDraftLook(draft, saved);
  const slides = useMemo(
    () => [
      ...PREVIEW_SLIDES,
      ...layouts.map(
        (review, index) =>
          ({
            number: PREVIEW_SLIDES.length + 1 + index,
            layout: review.layout.name,
            part: 1,
            deepDive: false,
            steps: review.steps,
            slots: review.sample,
          }) as unknown as RenderableSlide,
      ),
    ],
    [layouts],
  );
  return (
    <section
      data-testid={TEMPLATES_TEST_IDS.preview}
      aria-labelledby="template-editor-preview-heading"
      className="grid grid-cols-1 gap-2"
    >
      <h2 id="template-editor-preview-heading" className="text-sm font-semibold text-ink">
        Preview
      </h2>
      <p className="sr-only">
        {layouts.length === 0
          ? 'Preview of three sample slides in this template'
          : 'Preview of sample slides in this template, then its custom layouts'}
      </p>
      {/* Below 1024 px one row that scrolls sideways: however many layouts there are, the form stays close. */}
      <div className="min-w-0 max-lg:*:flex max-lg:*:overflow-x-auto max-lg:*:*:w-56 max-lg:*:*:max-w-4/5 max-lg:*:*:shrink-0">
        <LookPreview look={look} slides={slides} deck={sampleDeck} lead />
      </div>
    </section>
  );
}
