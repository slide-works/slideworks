import { memo, useId } from 'react';
import type { DeckPageSlide, SlideFinding } from '../../api/types';
import { PaperclipIcon } from '../../deckFiles/PaperclipIcon';
import { DECK_FILES_TEST_IDS as FILES_IDS } from '../../deckFiles/testIds';
import { SlideRenderer } from '../../slides/SlideRenderer';
import type { SlideDeck } from '../../slides/slots';
import { DeepDiveTag } from './DeepDiveTag';
import { FeedbackCountBadge } from './feedback/FeedbackCountBadge';
import { SlideChecksBadge } from './SlideChecksBadge';
import { useFitWidth } from './useFitWidth';

const SLIDE_WIDTH = 1920;

type SlideThumbProps = {
  slide: DeckPageSlide;
  deck: SlideDeck;
  total: number;
  findings?: SlideFinding[];
  // D12: this slide's open feedback, for the badge on its corner, and how much of it needs approval. 0 draws nothing.
  feedbackCount?: number;
  feedbackWaiting?: number;
  // How many of the deck's files go with this slide. 0 draws nothing.
  fileCount?: number;
  selected: boolean;
  onSelect(slideNumber: number): void;
};

// One slide of the grid: the real slide, every step revealed, scaled down with
// a CSS transform, under a button that opens it. Memoised, so stepping through
// the dialog redraws no thumbnail.
export const SlideThumb = memo(function SlideThumb({
  slide,
  deck,
  total,
  findings = [],
  feedbackCount = 0,
  feedbackWaiting = 0,
  fileCount = 0,
  selected,
  onSelect,
}: SlideThumbProps) {
  const { ref, scale } = useFitWidth<HTMLDivElement>(SLIDE_WIDTH);
  const selectId = useId();
  return (
    <li data-testid="deck-thumb" data-slide={slide.number} className="grid gap-1">
      <div
        ref={ref}
        className={`relative aspect-video overflow-hidden rounded-md border bg-panel ${
          selected ? 'border-accent ring-2 ring-accent' : 'border-edge hover:border-accent'
        }`}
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
        <button
          id={selectId}
          type="button"
          data-testid="deck-thumb-select"
          aria-pressed={selected}
          aria-haspopup="dialog"
          aria-label={`Slide ${slide.number}, ${slide.layout}${slide.deepDive ? ', deep dive' : ''}`}
          className="absolute inset-0 cursor-pointer rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          onClick={() => onSelect(slide.number)}
        />
        {/* A label, so the badge can show its title on hover and a click on it still opens the slide. */}
        <label htmlFor={selectId} className="absolute top-1 right-1 flex cursor-pointer">
          <SlideChecksBadge slide={slide.number} findings={findings} />
        </label>
        {/* One row along the foot. With large text on a narrow screen the two don't fit side by side: the paperclip goes
            up into the empty top left corner, so the badge covers none of its number. The bottom gap is in pixels, as the
            two stacked only just fit the picture. */}
        <div className="pointer-events-none absolute inset-x-1 bottom-[4px] flex flex-row-reverse flex-wrap-reverse items-end gap-x-1">
          <label htmlFor={selectId} className="pointer-events-auto flex cursor-pointer">
            <FeedbackCountBadge
              slide={slide.number}
              count={feedbackCount}
              waiting={feedbackWaiting}
            />
          </label>
          {fileCount > 0 && (
            <label htmlFor={selectId} className="pointer-events-auto mr-auto flex cursor-pointer">
              <span
                role="img"
                aria-label={fileCount === 1 ? '1 file' : `${fileCount} files`}
                data-testid={FILES_IDS.paperclip}
                className="inline-flex items-center gap-1 rounded-full border border-edge bg-panel px-2 py-0.5 text-xs font-semibold text-accent"
              >
                <PaperclipIcon />
                {fileCount}
              </span>
            </label>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-2 text-xs text-ink-muted">
        <span>{slide.number}</span>
        <span className="flex min-w-0 flex-wrap items-center justify-end gap-1.5">
          <span data-testid="deck-thumb-layout" className="font-mono">
            {slide.layout}
          </span>
          {slide.deepDive && <DeepDiveTag />}
        </span>
      </div>
    </li>
  );
});
