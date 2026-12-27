import { useEffect, useState } from 'react';

// The box that scrolls the card.
function scrollerOf(node: HTMLElement): HTMLElement | null {
  let box = node.parentElement;
  while (box !== null && !/auto|scroll/.test(getComputedStyle(box).overflowY))
    box = box.parentElement;
  return box;
}

// Whether `below` reaches under the top edge of the stuck `foot`, or further down. False while the foot scrolls with the
// card: it covers nothing then.
export function useHiddenUnder(below: HTMLElement | null, foot: HTMLElement | null): boolean {
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    const root = foot && scrollerOf(foot);
    if (below === null || foot === null || root === null) return;
    let edge: IntersectionObserver | undefined;
    // The foot's height is the margin, so a new size is watched anew. It reports at once, which starts the watch.
    const size = new ResizeObserver(() => {
      edge?.disconnect();
      if (getComputedStyle(foot).position !== 'sticky') {
        setHidden(false);
        return;
      }
      edge = new IntersectionObserver(
        (entries) => {
          const { boundingClientRect, rootBounds } = entries[entries.length - 1]!;
          setHidden(boundingClientRect.bottom > rootBounds!.bottom + 1);
        },
        { root, rootMargin: `0px 0px -${foot.offsetHeight}px 0px`, threshold: [0, 0.98, 1] },
      );
      edge.observe(below);
    });
    size.observe(foot);
    size.observe(root);
    return () => {
      size.disconnect();
      edge?.disconnect();
    };
  }, [below, foot]);

  return hidden && below !== null && foot !== null;
}
