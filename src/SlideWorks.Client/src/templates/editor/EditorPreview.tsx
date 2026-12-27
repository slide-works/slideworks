import palettesJson from '@contracts/palettes.json' with { type: 'json' };
import sampleDeckJson from '@contracts/sample-deck.json' with { type: 'json' };
import { useEffect, useMemo, useState } from 'react';
import type { DeckPlayView, LookPalette } from '../../api/types';
import { LookPreview } from '../../look/LookPreview';
import type { RenderableSlide } from '../../slides/SlideRenderer';
import { templatesApi } from '../api';
import { TEMPLATES_TEST_IDS } from '../testIds';
import type { LayoutReviewView, TemplateEditorView, TemplateManifest } from '../types';
import { lookFromManifest } from './preview/lookFromManifest';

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

// The palette a template that brings none draws in: the catalogue's default.
export const BASE_PALETTE: LookPalette = (() => {
  const palette = palettesJson.palettes.find((candidate) => candidate.isDefault);
  if (!palette) throw new Error('No default palette in palettes.json');
  return {
    name: palette.name,
    label: palette.label,
    tokens: palette.tokens as LookPalette['tokens'],
  };
})();

// The draft's custom layouts as compiled by the server, each with its sample slide. One that
// cannot be read is left out: the checklist says what is wrong with it.
function useDraftLayouts(
  id: string,
  entries: TemplateManifest['customLayouts'],
): LayoutReviewView[] {
  const [layouts, setLayouts] = useState<LayoutReviewView[]>([]);
  const wanted = JSON.stringify(entries.map(({ name, file }) => [name, file]));
  useEffect(() => {
    let active = true;
    const names = (JSON.parse(wanted) as [string, string][]).map(([name]) => name);
    void Promise.allSettled(names.map((name) => templatesApi.layoutReview(id, name))).then(
      (results) =>
        active &&
        setLayouts(
          results.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : [])),
        ),
    );
    return () => {
      active = false;
    };
  }, [id, wanted]);
  return layouts;
}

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
  const layouts = useDraftLayouts(draft.id, saved.manifest.customLayouts);
  const look = useMemo(
    () => ({
      ...lookFromManifest(draft.manifest, draft.assets, BASE_PALETTE),
      customLayouts: layouts.map((review) => review.layout),
    }),
    [draft.manifest, draft.assets, layouts],
  );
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
      className="grid gap-2"
    >
      <h2 id="template-editor-preview-heading" className="text-sm font-semibold text-ink">
        Preview
      </h2>
      <p className="sr-only">
        {layouts.length === 0
          ? 'Preview of three sample slides in this template'
          : 'Preview of sample slides in this template, then its custom layouts'}
      </p>
      <LookPreview look={look} slides={slides} deck={sampleDeck} lead />
    </section>
  );
}
