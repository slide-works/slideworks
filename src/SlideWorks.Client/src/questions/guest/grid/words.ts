import { useCallback, useState } from 'react';
import { roomFor, scrollerOf } from '../pad/screenRoom';

// The pad's width in the design, which leaves room beside it for a thumb to scroll the card.
const PAD_WIDTH = 240;
// It gives way to the idea's words no further than this, where it still takes a thumb.
const PAD_LEAST = 176;
// A focus ring reaches this far past what has it.
const RING = 4;

// The idea's words stick to the top of what scrolls, where there is width for that. Where a short phone has little more
// than the pad's height for them, the pad is then narrower by the words' height: both can be seen at once, and neither covers the other.
// Returns the words' ref callback (stick), the pad's width and the room to leave above what is brought into view.
export function useStuckWords() {
  const [size, setSize] = useState({ pad: PAD_WIDTH, above: 0 });
  const stick = useCallback((words: HTMLDivElement) => {
    const card = scrollerOf(words);
    const measure = () => {
      const stuck = getComputedStyle(words).position === 'sticky';
      const height = stuck ? Math.ceil(words.getBoundingClientRect().height) : 0;
      const fits = stuck ? roomFor(words, card) - height : PAD_WIDTH;
      setSize({
        pad: Math.max(PAD_LEAST, Math.min(PAD_WIDTH, fits)),
        above: stuck ? height + RING : 0,
      });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(words);
    if (card) observer.observe(card);
    // The screen can change with no box changing: a phone turned, or a window resized.
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);
  return { stick, ...size };
}
