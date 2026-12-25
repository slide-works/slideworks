import { useCallback, useState } from 'react';

// A tall picture's limit, the pad's own.
const TALLEST = 320;
// It gives way to the hint no further than this.
const LEAST = 176;
// Between the hint and the pad.
const GAP = 10;
// A focus ring reaches this far past what has it.
const RING = 4;

// What the card scrolls in, if anything.
function scrollerOf(el: Element): Element | null {
  for (let at = el.parentElement; at; at = at.parentElement)
    if (/auto|scroll/.test(getComputedStyle(at).overflowY)) return at;
  return null;
}

// The hint sticks to the top of the card, where there is width for that, and a tall picture is then no taller than what
// is left of the card under it, so both show at once. Returns the hint's ref callback (stick), the picture's greatest
// height and the room to leave above what is brought into view.
export function useRoomUnderHint() {
  const [size, setSize] = useState({ tallest: TALLEST, above: 0 });
  const stick = useCallback((hint: HTMLParagraphElement) => {
    const card = scrollerOf(hint);
    const observer = new ResizeObserver(() => {
      const stuck = getComputedStyle(hint).position === 'sticky';
      const height = stuck ? Math.ceil(hint.getBoundingClientRect().height) : 0;
      const left = stuck && card ? card.clientHeight - height - GAP : TALLEST;
      setSize({
        tallest: Math.max(LEAST, Math.min(TALLEST, left)),
        above: stuck ? height + RING : 0,
      });
    });
    observer.observe(hint);
    if (card) observer.observe(card);
    return () => observer.disconnect();
  }, []);
  return { stick, ...size };
}
