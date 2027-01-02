import { memo } from 'react';
import type { DeckPageSlide } from '../../api/types';
import { SlideRenderer } from '../../slides/SlideRenderer';
import type { SlideDeck } from '../../slides/slots';
import { DeepDiveTag } from '../deck/DeepDiveTag';
import { useFitWidth } from '../deck/useFitWidth';
import { RESULTS_TEST_IDS as IDS } from './testIds';

const SLIDE_WIDTH = 1920;

// The slide a question was asked on, as the deck page's grid draws it, with nothing to press. Memoised, so a live
// refresh redraws no slide.
export const SlidePicture = memo(function SlidePicture({
  slide,
  deck,
  total,
}: {
  slide: DeckPageSlide;
  deck: SlideDeck;
  total: number;
}) {
  const { ref, scale } = useFitWidth<HTMLDivElement>(SLIDE_WIDTH);
  return (
    <div data-testid={IDS.cardSlide} data-slide={slide.number} className="grid gap-1">
      <div
        ref={ref}
        className="relative aspect-video overflow-hidden rounded-md border border-edge bg-panel"
      >
        {/* A picture of the slide: hidden from assistive tech, and inert so nothing in it takes focus. */}
        <div
          aria-hidden
          inert
          className="pointer-events-none absolute top-0 left-0 origin-top-left"
          style={{ transform: `scale(${scale})`, visibility: scale > 0 ? 'visible' : 'hidden' }}
        >
          <SlideRenderer slide={slide} deck={deck} total={total} step={slide.steps} still />
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-2 text-xs text-ink-muted">
        <span>{slide.number}</span>
        <span className="flex min-w-0 flex-wrap items-center justify-end gap-1.5">
          <span className="font-mono">{slide.layout}</span>
          {slide.deepDive && <DeepDiveTag />}
        </span>
      </div>
    </div>
  );
});
