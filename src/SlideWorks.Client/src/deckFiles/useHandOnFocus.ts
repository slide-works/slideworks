import { useLayoutEffect, type RefObject } from 'react';

// When the element goes while focus is in it, `back` puts focus somewhere else, so it never drops to the page.
export function useHandOnFocus(element: RefObject<HTMLElement | null>, back: () => void) {
  useLayoutEffect(() => {
    const own = element.current!;
    return () => {
      if (own.contains(document.activeElement)) back();
    };
  }, [element, back]);
}
