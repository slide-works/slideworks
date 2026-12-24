import { useEffect, useId } from 'react';
import { ModalDialog } from '../components/sharing/ModalDialog';
import { SlideFace } from './SlideFace';
import { PREVIEW_TEST_IDS } from './testIds';
import type { PreviewSlide, PreviewState } from './types';

type SlideDialogProps = {
  slide: PreviewSlide;
  slides: PreviewSlide[];
  preview: PreviewState;
  onShow(number: number): void;
  onClose(): void;
};

// Kept focusable at either end (aria-disabled, not disabled): a disabled button would drop focus out of the dialog.
const MOVE = 'btn-ghost aria-disabled:cursor-default aria-disabled:opacity-40';

// One slide, large, with its notes. Previous, Next and the arrow keys go to the nearest slide that is drawn.
export function SlideDialog({ slide, slides, preview, onShow, onClose }: SlideDialogProps) {
  const titleId = useId();
  const bodyId = useId();
  const drawn = slides.filter((other) => other.state === 'drawn');
  const previous = drawn.filter((other) => other.number < slide.number).at(-1)?.number;
  const next = drawn.find((other) => other.number > slide.number)?.number;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const to = { ArrowLeft: previous, ArrowRight: next }[event.key];
      if (to !== undefined) {
        event.preventDefault();
        onShow(to);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [previous, next, onShow]);

  return (
    <ModalDialog
      labelledBy={titleId}
      describedBy={bodyId}
      testId={PREVIEW_TEST_IDS.dialog}
      widthClassName="max-w-[860px]"
      onClose={onClose}
    >
      <div className="sticky top-0 flex flex-wrap items-center gap-2 border-b border-edge bg-panel px-4 py-3">
        <h2 id={titleId} className="mr-auto min-w-0 text-base font-bold wrap-anywhere">
          Slide {slide.number} · {slide.name}
        </h2>
        <button
          type="button"
          data-testid={PREVIEW_TEST_IDS.previous}
          aria-disabled={previous === undefined}
          className={MOVE}
          onClick={() => previous !== undefined && onShow(previous)}
        >
          Previous
        </button>
        <button
          type="button"
          data-testid={PREVIEW_TEST_IDS.next}
          aria-disabled={next === undefined}
          className={MOVE}
          onClick={() => next !== undefined && onShow(next)}
        >
          Next
        </button>
        <button
          type="button"
          data-testid={PREVIEW_TEST_IDS.close}
          className="btn-ghost"
          onClick={onClose}
        >
          Close
        </button>
      </div>
      <div id={bodyId} className="grid grid-cols-[minmax(0,1fr)] gap-3 p-4">
        <SlideFace slide={slide} preview={preview} />
        {slide.notes !== null && (
          <div data-testid={PREVIEW_TEST_IDS.notes} className="grid gap-1">
            <h3 className="text-xs font-semibold tracking-wide text-ink-muted uppercase">Notes</h3>
            <p className="text-meta wrap-anywhere whitespace-pre-wrap">{slide.notes}</p>
          </div>
        )}
      </div>
    </ModalDialog>
  );
}
