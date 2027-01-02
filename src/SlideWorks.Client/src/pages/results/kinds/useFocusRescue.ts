import { useCallback, useLayoutEffect, useRef } from 'react';

// For a button that can go while it has the focus: put the ref on it, and the focus goes to `target()` instead of
// dropping to the page.
export function useFocusRescue(target: () => HTMLElement | null | undefined) {
  const lost = useRef(false);
  const ref = useCallback((button: HTMLButtonElement) => {
    // Runs before the button leaves the page, while it still has the focus.
    return () => {
      if (document.activeElement === button) lost.current = true;
    };
  }, []);
  useLayoutEffect(() => {
    if (!lost.current) return;
    lost.current = false;
    target()?.focus({ preventScroll: true });
  });
  return ref;
}
