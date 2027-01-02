import { useCallback, useLayoutEffect, useRef } from 'react';

// For an element that can go while it has the focus: put the ref on it, and the focus goes to `target(was)` instead of
// dropping to the page. `was` is the element's place among its siblings.
export function useFocusRescue(target: (was: number) => HTMLElement | null | undefined) {
  const lost = useRef<number | null>(null);
  // A callback ref with a cleanup is never called with null.
  const ref = useCallback((element: HTMLElement | null) => {
    // Runs before the element leaves the page, while it still has the focus.
    return () => {
      if (element && document.activeElement === element) {
        lost.current = Array.from(element.parentElement?.children ?? []).indexOf(element);
      }
    };
  }, []);
  useLayoutEffect(() => {
    const was = lost.current;
    if (was === null) return;
    lost.current = null;
    target(was)?.focus({ preventScroll: true });
  });
  return ref;
}
