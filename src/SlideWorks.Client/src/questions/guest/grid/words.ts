import { useCallback, useState } from 'react';

// The pad's width in the design, which leaves room beside it for a thumb to scroll the card.
const PAD_WIDTH = 240;
// It gives way to the idea's words no further than this, where it still takes a thumb.
const PAD_LEAST = 176;
// A focus ring reaches this far past what has it.
const RING = 4;

// What the card scrolls in, if anything.
function scrollerOf(el: Element): Element | null {
  for (let at = el.parentElement; at; at = at.parentElement)
    if (/auto|scroll/.test(getComputedStyle(at).overflowY)) return at;
  return null;
}

// The idea's words stick to the top of the card, where there is width for that. A short phone's card is no taller than
// the pad, so the pad is then narrower by the words' height: both can be seen at once, and neither covers the other.
// Returns the words' ref callback (stick), the pad's width and the room to leave above what is brought into view.
export function useStuckWords() {
  const [size, setSize] = useState({ pad: PAD_WIDTH, above: 0 });
  const stick = useCallback((words: HTMLDivElement) => {
    const card = scrollerOf(words);
    const observer = new ResizeObserver(() => {
      const stuck = getComputedStyle(words).position === 'sticky';
      const height = stuck ? Math.ceil(words.getBoundingClientRect().height) : 0;
      const fits = stuck && card ? card.clientHeight - height : PAD_WIDTH;
      setSize({
        pad: Math.max(PAD_LEAST, Math.min(PAD_WIDTH, fits)),
        above: stuck ? height + RING : 0,
      });
    });
    observer.observe(words);
    if (card) observer.observe(card);
    return () => observer.disconnect();
  }, []);
  return { stick, ...size };
}
