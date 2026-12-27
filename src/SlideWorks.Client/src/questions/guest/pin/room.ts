import { useCallback, useState } from 'react';
import { roomFor, scrollerOf } from '../pad/screenRoom';

// A tall picture's limit, the pad's own.
const TALLEST = 320;
// It gives way to the hint no further than this.
const LEAST = 176;
// Between the hint and the pad.
const GAP = 10;
// A focus ring reaches this far past what has it.
const RING = 4;

// The hint sticks to the top of what scrolls, where there is width for that, and a tall picture is then no taller than
// what is left under it, so both show at once. Returns the hint's ref callback (stick), the picture's greatest
// height and the room to leave above what is brought into view.
export function useRoomUnderHint() {
  const [size, setSize] = useState({ tallest: TALLEST, above: 0 });
  const stick = useCallback((hint: HTMLParagraphElement) => {
    const card = scrollerOf(hint);
    const measure = () => {
      const stuck = getComputedStyle(hint).position === 'sticky';
      const height = stuck ? Math.ceil(hint.getBoundingClientRect().height) : 0;
      const left = stuck ? roomFor(hint, card) - height - GAP : TALLEST;
      setSize({
        tallest: Math.max(LEAST, Math.min(TALLEST, left)),
        above: stuck ? height + RING : 0,
      });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(hint);
    if (card) observer.observe(card);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);
  return { stick, ...size };
}
