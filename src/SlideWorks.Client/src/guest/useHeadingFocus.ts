import { useEffect, useRef } from 'react';

// A screen that replaces another puts the focus on its heading, so that it is read out. Not while a dialog is open over
// the screen: the focus stays in the dialog, which Escape then still closes.
export function useHeadingFocus() {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!document.querySelector('[role="dialog"][aria-modal="true"]')) heading.current?.focus();
  }, []);
  return heading;
}
