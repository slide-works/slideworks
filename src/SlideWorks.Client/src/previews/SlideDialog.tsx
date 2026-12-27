import { useEffect, useId, useLayoutEffect, useRef } from 'react';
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

// One slide, large, with its notes. Previous, Next and the arrow keys go to the nearest slide that is drawn.
export function SlideDialog({ slide, slides, preview, onShow, onClose }: SlideDialogProps) {
  const titleId = useId();
  const hintId = useId();
  const title = useRef<HTMLHeadingElement>(null);
  const notes = useRef<HTMLDivElement>(null);
  const drawn = slides.filter((other) => other.state === 'drawn');
  const previous = drawn.filter((other) => other.number < slide.number).at(-1)?.number;
  const next = drawn.find((other) => other.number > slide.number)?.number;

  // Another slide starts at its top. The same slide with new data stays where it was.
  useLayoutEffect(() => {
    title.current?.closest('dialog')?.scrollTo({ top: 0 });
    notes.current?.scrollTo({ top: 0 });
  }, [slide.number]);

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
      describedBy={hintId}
      testId={PREVIEW_TEST_IDS.dialog}
      widthClassName="flex h-[calc(100dvh-2rem)] max-h-[calc(100dvh-2rem)] max-w-[860px] flex-col sm:h-[calc(100dvh-4rem)] sm:max-h-[calc(100dvh-4rem)]"
      onClose={onClose}
    >
      <div className="sticky top-0 flex flex-wrap items-center gap-2 border-b border-edge bg-panel px-4 py-3">
        {/* Live, so a screen reader hears which slide Previous, Next and the arrow keys went to. */}
        <h2
          ref={title}
          id={titleId}
          aria-live="polite"
          aria-atomic="true"
          title={slide.name}
          className="min-w-0 flex-1 truncate text-base font-bold max-sm:basis-full"
        >
          Slide {slide.number} · {slide.name}
        </h2>
        <button
          type="button"
          data-testid={PREVIEW_TEST_IDS.previous}
          aria-disabled={previous === undefined}
          className="btn-ghost"
          onClick={() => previous !== undefined && onShow(previous)}
        >
          Previous
        </button>
        <button
          type="button"
          data-testid={PREVIEW_TEST_IDS.next}
          aria-disabled={next === undefined}
          className="btn-ghost"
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
      <p id={hintId} className="sr-only">
        Previous, Next and the arrow keys move between the drawn slides.
      </p>
      {/* The dialog's size comes from the window, so the slide shrinks when the window is short (down to 20rem wide,
          past that the dialog scrolls) and the notes scroll in what is left. */}
      <div className="flex min-h-[27rem] flex-1 flex-col gap-3 p-4 [container-type:size]">
        <div className="mx-auto w-full max-w-[max(20rem,calc((100cqh-12.75rem)*16/9))]">
          <SlideFace slide={slide} preview={preview} />
        </div>
        {slide.notes !== null && (
          <div
            ref={notes}
            role="region"
            aria-label="Notes"
            tabIndex={0}
            data-testid={PREVIEW_TEST_IDS.notes}
            className="grid min-h-48 flex-1 basis-0 content-start gap-1 overflow-y-auto rounded-md focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
          >
            <h3 className="text-xs font-semibold tracking-wide text-ink-muted uppercase">Notes</h3>
            <p className="text-meta wrap-anywhere whitespace-pre-wrap">{slide.notes}</p>
          </div>
        )}
      </div>
    </ModalDialog>
  );
}
