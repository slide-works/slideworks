import { useLayoutEffect, type RefObject } from 'react';

// When a part of the card goes while it has the focus, the focus moves to the question's heading rather than falling to
// the page. A layout effect's cleanup runs while the part is still in the page, so it can still tell. The heading may be
// part of what takes its place, so it is looked for once that is in the page.
export function useFocusHandOn(part: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const node = part.current;
    return () => {
      if (node?.contains(document.activeElement))
        queueMicrotask(() =>
          document.querySelector<HTMLElement>('[data-question-heading]')?.focus(),
        );
    };
  }, [part]);
}
