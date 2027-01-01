import { useLayoutEffect, useState, type RefObject } from 'react';

// Hides the oldest answers until the newest fit in the box, and returns how many it hid. It measures in layout px, so
// the player's scaling doesn't change it, and again once a late font has loaded.
export function useNewestThatFit(box: RefObject<HTMLElement | null>, drawn: unknown): number {
  const [hidden, setHidden] = useState(0);
  useLayoutEffect(() => {
    const element = box.current;
    if (element === null) return;
    let active = true;
    const fit = () => {
      if (!active) return;
      const items = [...element.querySelectorAll('li')];
      for (const item of items) item.hidden = false;
      // Every height is read once, with all answers showing, and the older ones are then hidden in one go: measuring
      // after each would lay the wall out again for every answer.
      const room = element.clientHeight;
      const wall = items[0]?.parentElement?.offsetHeight ?? 0;
      const tops = items.map((item) => item.offsetTop);
      let first = 0;
      while (room > 0 && first < items.length - 1 && wall - (tops[first]! - tops[0]!) > room)
        first++;
      for (const item of items.slice(0, first)) item.hidden = true;
      setHidden(first);
      if (document.fonts.status === 'loading') void document.fonts.ready.then(fit);
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [box, drawn]);
  return hidden;
}
