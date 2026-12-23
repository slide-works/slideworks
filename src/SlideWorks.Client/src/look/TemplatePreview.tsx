import sampleDeckJson from '@contracts/sample-deck.json' with { type: 'json' };
import type { DeckPlayView, LooksPalette, LooksTemplate } from '../api/types';
import { LookPreview } from './LookPreview';
import { lookOf } from './lookOf';

// The sample deck's title slide and one content slide, as in the mockup.
const sampleDeck = sampleDeckJson as DeckPlayView;
const PREVIEW_SLIDES = sampleDeck.slides.filter((slide) => [1, 8].includes(slide.number));

// GET /api/looks carries no date, so the preview's footer has none (no Date in the SPA).
const NO_FOOTER_DATE = '';

export type TemplatePreviewProps = {
  template: LooksTemplate;
  palette: LooksPalette;
  note: string;
  noteTestId: string;
};

// Two sample slides under a template and palette, with a line saying what they show.
export function TemplatePreview({ template, palette, note, noteTestId }: TemplatePreviewProps) {
  return (
    <div className="grid content-start gap-2">
      <LookPreview look={lookOf(template, palette, NO_FOOTER_DATE)} slides={PREVIEW_SLIDES} />
      <p data-testid={noteTestId} className="text-meta text-ink-muted">
        {note}
      </p>
    </div>
  );
}
