import { useEffect, useLayoutEffect, useRef, type FocusEvent, type RefObject } from 'react';

// A round that ends by itself disables Send, and focus on it would fall to the page: it goes to the box instead. Spread
// the result on the Send button.
export function useSendFocus(timedOut: boolean, box: RefObject<HTMLElement | null>) {
  const button = useRef<HTMLButtonElement>(null);
  // Disabling a focused button blurs it with no new target, so that blur doesn't count as leaving.
  const focused = useRef(false);
  // Once focus is on anything else the guest has left Send, so nothing is pulled to the box, which opens a keyboard.
  useEffect(() => {
    const onFocus = (event: globalThis.FocusEvent) => {
      if (event.target !== button.current) focused.current = false;
    };
    document.addEventListener('focusin', onFocus);
    return () => document.removeEventListener('focusin', onFocus);
  }, []);
  useLayoutEffect(() => {
    const active = document.activeElement;
    if (timedOut && focused.current && (active === document.body || active === button.current))
      box.current?.focus();
  }, [timedOut, box]);
  return {
    ref: button,
    onFocus: () => {
      focused.current = true;
    },
    onBlur: (event: FocusEvent<HTMLButtonElement>) => {
      if (event.relatedTarget !== null || !event.currentTarget.disabled) focused.current = false;
    },
  };
}
