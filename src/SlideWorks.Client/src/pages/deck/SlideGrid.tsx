import { useMemo } from 'react';
import type { DeckPageView, SlideFinding } from '../../api/types';
import { slideDeckOf } from './slideDeckOf';
import { SlideThumb } from './SlideThumb';

type SlideGridProps = {
  view: DeckPageView;
  findings: ReadonlyMap<number, SlideFinding[]>;
  measured: boolean;
  selected: number;
  onSelect(slideNumber: number): void;
};

const NO_FINDINGS: SlideFinding[] = [];

// Every slide of the deck as a thumbnail, in order.
export function SlideGrid({ view, findings, measured, selected, onSelect }: SlideGridProps) {
  const deck = useMemo(() => slideDeckOf(view), [view]);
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
          selected={slide.number === selected}
          onSelect={onSelect}
        />
      ))}
    </ol>
  );
}
