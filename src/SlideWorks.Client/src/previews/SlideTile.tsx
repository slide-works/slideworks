import { handsOnFromButton, handsOnFromSlide } from './focus';
import { SlideFace } from './SlideFace';
import { PREVIEW_TEST_IDS } from './testIds';
import type { PreviewSlide, PreviewState } from './types';

type SlideTileProps = {
  slide: PreviewSlide;
  preview: PreviewState;
  onOpen(number: number): void;
};

// One slide of the grid. Only a drawn slide can be opened.
export function SlideTile({ slide, preview, onOpen }: SlideTileProps) {
  const face = <SlideFace slide={slide} preview={preview} />;
  return (
    // Focusable from code: where focus goes back to when the slide can no longer be opened.
    <figure
      ref={handsOnFromSlide}
      data-testid={PREVIEW_TEST_IDS.slide}
      data-slide={slide.number}
      tabIndex={-1}
      className="m-0 grid min-w-0 content-start gap-1.5"
    >
      {slide.state === 'drawn' ? (
        <button
          ref={handsOnFromButton}
          type="button"
          data-testid={PREVIEW_TEST_IDS.openSlide}
          aria-label={`Open slide ${slide.number}, ${slide.name}`}
          className="block w-full rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          onClick={() => onOpen(slide.number)}
        >
          {face}
        </button>
      ) : (
        face
      )}
      <figcaption className="text-meta wrap-anywhere text-ink-muted">
        <b className="text-ink">{slide.number}</b> {slide.name}
        {slide.warnings.map((warning, index) => (
          <span key={index} className="block text-warn">
            {warning}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}
