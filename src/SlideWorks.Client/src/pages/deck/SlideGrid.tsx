import { useMemo } from 'react';
import { useDeckFilesContext } from '../../deckFiles/useDeckFiles';
import type { DeckPageView, SlideFinding } from '../../api/types';
import { slideDeckOf } from './slideDeckOf';
import type { OpenFeedback } from '../../feedback/openFeedbackCounts';
import { SlideThumb } from './SlideThumb';

type SlideGridProps = {
  view: DeckPageView;
  findings: ReadonlyMap<number, SlideFinding[]>;
  measured: boolean;
  selected: number;
  onSelect(slideNumber: number): void;
  // D12: each slide's open feedback count, for its thumbnail's badge. A slide with none is left out.
  feedbackCounts: ReadonlyMap<number, OpenFeedback>;
};

const NO_FINDINGS: SlideFinding[] = [];

// Every slide of the deck as a thumbnail, in order.
export function SlideGrid({
  view,
  findings,
  measured,
  selected,
  onSelect,
  feedbackCounts,
}: SlideGridProps) {
  const deck = useMemo(() => slideDeckOf(view), [view]);
  // Null for a person who can't edit: no paperclips.
  const files = useDeckFilesContext();
  const fileCounts = new Map<string, number>();
  for (const file of files?.items ?? []) {
    for (const { id } of file.slides) fileCounts.set(id, (fileCounts.get(id) ?? 0) + 1);
  }
  if (view.slides.length === 0) {
    return (
      <p
        data-testid="deck-no-slides"
        className="panel px-6 py-10 text-center text-meta text-ink-muted"
      >
        No slides yet. Ask a connected agent to add some.
      </p>
    );
  }
  return (
    <ol
      data-testid="deck-thumbs"
      data-checks-measured={measured ? 'true' : 'false'}
      className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-4"
    >
      {view.slides.map((slide) => (
        <SlideThumb
          key={slide.number}
          slide={slide}
          deck={deck}
          total={view.slides.length}
          findings={findings.get(slide.number) ?? NO_FINDINGS}
          fileCount={fileCounts.get(slide.id) ?? 0}
          feedbackCount={feedbackCounts.get(slide.number)?.open ?? 0}
          feedbackWaiting={feedbackCounts.get(slide.number)?.waiting ?? 0}
          selected={slide.number === selected}
          onSelect={onSelect}
        />
      ))}
    </ol>
  );
}
