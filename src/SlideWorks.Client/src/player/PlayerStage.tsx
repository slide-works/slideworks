import { useRef, type MouseEvent, type TouchEvent } from 'react';
import type { DeckPlayView } from '../api/types';
import { QuestionCardLayer } from '../qa/screen/QuestionCardLayer';
import { ReactionsLayer } from '../qa/screen/ReactionsLayer';
import { lookStyle } from '../look/lookStyle';
import type { SlideDeck } from '../slides/slots';
import type { PlayerPosition } from './parseHash';
import { CaptionsLayer } from './captions/CaptionsLayer';
import { PlayerSlide } from './PlayerSlide';
import { CANVAS_HEIGHT, CANVAS_WIDTH, useCanvasScale } from './useCanvasScale';

// A horizontal swipe longer than this moves one step or slide.
const SWIPE_PX = 50;

type PlayerStageProps = {
  deck: DeckPlayView;
  slideDeck: SlideDeck;
  position: PlayerPosition;
  onNext(): void;
  onPrevious(): void;
};

// The black stage with the 1920×1080 canvas scaled to fit and centred, every
// slide stacked on it. A click on its left third goes back and on its right
// third goes forward, unless it lands on a link, a video or a wheel; a one-finger swipe goes the way the finger moved.
export function PlayerStage({ deck, slideDeck, position, onNext, onPrevious }: PlayerStageProps) {
  const stage = useRef<HTMLDivElement>(null);
  const canvasFit = useCanvasScale(stage);
  const touchStart = useRef<{ x: number; y: number } | null>(null);

  const onClick = (event: MouseEvent<HTMLDivElement>) => {
    // A click on a link opens its tab, a click on an embedded video plays it and a click on a wheel spins it.
    // None of them moves the slide.
    if (
      event.target instanceof Element &&
      event.target.closest('a[href], [data-video-player], [data-wheel-spin]') !== null
    ) {
      return;
    }
    const box = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width;
    if (x < 1 / 3) onPrevious();
    else if (x > 2 / 3) onNext();
  };

  // One finger only: a second finger (a pinch, a two-finger scroll) cancels
  // the gesture, and it stays cancelled until every finger is lifted.
  const onTouchStart = (event: TouchEvent<HTMLDivElement>) => {
    if (event.touches.length > 1) {
      touchStart.current = null;
      return;
    }
    const touch = event.changedTouches[0];
    touchStart.current = { x: touch.clientX, y: touch.clientY };
  };

  const onTouchEnd = (event: TouchEvent<HTMLDivElement>) => {
    const start = touchStart.current;
    touchStart.current = null;
    if (!start || event.touches.length > 0) return;
    const touch = event.changedTouches[0];
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) <= SWIPE_PX || Math.abs(dx) <= Math.abs(dy)) return;
    if (dx < 0) onNext();
    else onPrevious();
  };

  return (
    <div
      ref={stage}
      data-testid="player-stage"
      className="relative min-h-0 flex-1 overflow-hidden"
      onClick={onClick}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      <div
        data-testid="player-canvas"
        className="absolute top-0 left-0 overflow-hidden"
        style={{
          width: CANVAS_WIDTH,
          height: CANVAS_HEIGHT,
          transformOrigin: '0 0',
          transform: canvasFit
            ? `translate(${canvasFit.left}px, ${canvasFit.top}px) scale(${canvasFit.scale})`
            : undefined,
          visibility: canvasFit ? undefined : 'hidden',
        }}
      >
        {deck.slides.map((slide) => (
          <PlayerSlide
            key={slide.number}
            slide={slide}
            deck={slideDeck}
            total={deck.slides.length}
            active={slide.number === position.slide}
            // Only the slide showing gets its step. Reveal sets an inline
            // visibility:visible on every item it shows, which beats the hidden
            // layer around it, so an inactive slide shows none of its items.
            step={slide.number === position.slide ? position.step : 0}
          />
        ))}
        <QuestionCardLayer onQaSlide={deck.slides[position.slide - 1]?.layout === 'qa'} />
        <ReactionsLayer />
        {/* The bar takes the deck's palette and fonts, as a slide does: the canvas itself carries no look. */}
        <div style={{ ...lookStyle(slideDeck.look), display: 'contents' }}>
          <CaptionsLayer enabled={slideDeck.look.captions} />
        </div>
      </div>
    </div>
  );
}
