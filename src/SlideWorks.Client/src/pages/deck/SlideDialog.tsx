import { useEffect, useMemo, useRef } from 'react';
import type { KeyboardEvent, MouseEvent, PointerEvent, TouchEvent } from 'react';
import type { DeckPageSlide, DeckPageView, SlideFinding } from '../../api/types';
import { ModalDialog } from '../../components/sharing/ModalDialog';
import { SlideRenderer } from '../../slides/SlideRenderer';
import { slideDeckOf } from './slideDeckOf';
import { DeepDiveTag } from './DeepDiveTag';
import { SlideDetails } from './SlideDetails';
import { SlidePresent } from './SlidePresent';
import { SlideQaSwitches } from './SlideQaSwitches';
import { SLIDE_DIALOG_TEST_IDS as IDS } from './testIds';
import { useFitWidth } from './useFitWidth';

const SLIDE_WIDTH = 1920;
// On a sideways phone the slide is limited by the height left under the title row, so all of it shows at 16:9. The rem
// is the dialog's margin, that row and the padding above the slide; a live talk adds its line to the row.
const SHORT_SCREEN =
  '[@media(pointer:coarse)_and_(max-height:500px)]:max-w-[calc((100dvh-8.5rem)*16/9)]';
const SHORT_SCREEN_LIVE =
  '[@media(pointer:coarse)_and_(max-height:500px)]:max-w-[calc((100dvh-10.25rem)*16/9)]';
// How far a finger travels sideways before it counts as a swipe.
const SWIPE_PX = 50;

type SlideDialogProps = {
  view: DeckPageView;
  slide: DeckPageSlide;
  findings: SlideFinding[];
  unchecked: boolean;
  // Shows another slide of the deck.
  onStep(slideNumber: number): void;
  onClose(): void;
};

// One slide opened large over the deck page's grid, with every step revealed, its details and a Present that starts
// there. Arrows and a swipe step between slides; Close, Esc and a click outside return to the grid. For a person who can
// edit, it sits under QaControlLive for the slide's switches.
export function SlideDialog({
  view,
  slide,
  findings,
  unchecked,
  onStep,
  onClose,
}: SlideDialogProps) {
  const total = view.slides.length;
  const heading = useRef<HTMLHeadingElement>(null);
  // True when a press started outside the dialog with no menu open, so its click closes the dialog.
  const pressedOutside = useRef(false);
  const swipeFrom = useRef<{ x: number; y: number } | null>(null);
  // The slide last asked for and not yet shown: a quick second step counts from it, not from the one still drawn.
  const asked = useRef<number | null>(null);

  // After ModalDialog's showModal, which would leave focus on Present: the heading is what a screen reader reads out.
  useEffect(() => heading.current?.focus(), []);
  // A step can remove the control that had focus (the checks' "Show fewer", a switch): the heading takes it back.
  useEffect(() => {
    if (document.activeElement === document.body) heading.current?.focus();
    if (asked.current === slide.number) asked.current = null;
  }, [slide.number]);
  // A slide added or deleted meanwhile: what was asked for may be gone.
  useEffect(() => {
    asked.current = null;
  }, [total]);

  const step = (by: number) => {
    const number = (asked.current ?? slide.number) + by;
    if (!view.slides.some((candidate) => candidate.number === number)) return;
    asked.current = number;
    onStep(number);
  };

  function onKeyDown(event: KeyboardEvent) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      if ((event.target as Element).closest('input, textarea, select, [role="menu"]')) return;
      event.preventDefault();
      step(event.key === 'ArrowRight' ? 1 : -1);
    } else if (event.key === 'Tab' && event.shiftKey && event.target === heading.current) {
      // The heading is not a tab stop, so ModalDialog's wrap doesn't see it: keep focus inside.
      event.preventDefault();
    }
  }

  // A click on the backdrop lands on the <dialog> element itself.
  function onPointerDown(event: PointerEvent) {
    pressedOutside.current =
      event.target instanceof HTMLDialogElement &&
      !isInside(event.target, event) &&
      event.target.querySelector('[role="menu"]') === null;
  }
  function onClick(event: MouseEvent) {
    if (pressedOutside.current && event.target instanceof HTMLDialogElement) onClose();
  }

  function onTouchStart(event: TouchEvent) {
    const touch = event.touches.length === 1 ? event.touches[0] : null;
    swipeFrom.current = touch && { x: touch.clientX, y: touch.clientY };
  }
  function onTouchEnd(event: TouchEvent) {
    const from = swipeFrom.current;
    swipeFrom.current = null;
    if (from === null) return;
    const across = event.changedTouches[0].clientX - from.x;
    const down = event.changedTouches[0].clientY - from.y;
    if (Math.abs(across) > SWIPE_PX && Math.abs(across) > Math.abs(down)) step(across < 0 ? 1 : -1);
  }

  const button = 'btn-ghost';

  return (
    // Not a box of its own: it only hears what bubbles up from the dialog.
    <div className="contents" onKeyDown={onKeyDown} onPointerDown={onPointerDown} onClick={onClick}>
      <ModalDialog
        labelledBy="slide-dialog-title"
        describedBy="slide-dialog-layout"
        testId={IDS.dialog}
        widthClassName="max-w-[860px] max-sm:m-0 max-sm:h-dvh max-sm:max-h-dvh max-sm:w-full max-sm:max-w-full max-sm:rounded-none"
        onClose={onClose}
      >
        <div className="sticky top-0 z-20 flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-edge bg-panel px-4 py-3">
          <h3
            id="slide-dialog-title"
            ref={heading}
            tabIndex={-1}
            data-testid={IDS.title}
            className="text-base font-semibold outline-none"
          >
            Slide {slide.number} of {total}
          </h3>
          <span id="slide-dialog-layout" className="font-mono text-xs text-ink-muted max-sm:hidden">
            {slide.layout}
          </span>
          {slide.deepDive && <DeepDiveTag />}
          <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
            <SlidePresent playUrl={view.playUrl} number={slide.number} live={view.join.live} />
            <button type="button" data-testid={IDS.close} className="btn-ghost" onClick={onClose}>
              ✕ Close
            </button>
          </div>
          {view.join.live && (
            <p
              data-testid={IDS.liveHint}
              className="basis-full text-meta font-medium text-ok sm:text-right"
            >
              ● The talk is live, so Present opens at the slide the room is on.
            </p>
          )}
        </div>
        <div className="grid grid-cols-1 gap-3 p-4">
          <div
            data-testid={IDS.slide}
            className={`mx-auto w-full touch-pan-y ${view.join.live ? SHORT_SCREEN_LIVE : SHORT_SCREEN}`}
            onTouchStart={onTouchStart}
            onTouchEnd={onTouchEnd}
          >
            <LargeSlide key={slide.number} view={view} slide={slide} />
          </div>
          <div className="flex justify-between gap-2">
            <button
              type="button"
              data-testid={IDS.previous}
              aria-label="Previous slide"
              aria-disabled={slide.number === 1}
              className={button}
              onClick={() => step(-1)}
            >
              ‹ Previous
            </button>
            <button
              type="button"
              data-testid={IDS.next}
              aria-label="Next slide"
              aria-disabled={slide.number === total}
              className={button}
              onClick={() => step(1)}
            >
              Next ›
            </button>
          </div>
          <SlideDetails slide={slide} findings={findings} unchecked={unchecked}>
            {view.canEdit && (
              <SlideQaSwitches key={slide.number} deckId={view.id} slide={slide.number} />
            )}
          </SlideDetails>
        </div>
      </ModalDialog>
    </div>
  );
}

function isInside(element: Element, at: { clientX: number; clientY: number }): boolean {
  const box = element.getBoundingClientRect();
  return (
    at.clientX >= box.left &&
    at.clientX <= box.right &&
    at.clientY >= box.top &&
    at.clientY <= box.bottom
  );
}

// The slide at the dialog's width: like a thumbnail, a picture with every step revealed, inert and not running.
function LargeSlide({ view, slide }: { view: DeckPageView; slide: DeckPageSlide }) {
  const { ref, scale } = useFitWidth<HTMLDivElement>(SLIDE_WIDTH);
  const deck = useMemo(() => slideDeckOf(view), [view]);
  return (
    <div ref={ref} className="relative aspect-video overflow-hidden rounded-lg border border-edge">
      <div
        aria-hidden
        inert
        className="pointer-events-none absolute top-0 left-0 origin-top-left"
        style={{ transform: `scale(${scale})`, visibility: scale > 0 ? 'visible' : 'hidden' }}
      >
        <SlideRenderer slide={slide} deck={deck} total={view.slides.length} step={slide.steps} />
      </div>
    </div>
  );
}
