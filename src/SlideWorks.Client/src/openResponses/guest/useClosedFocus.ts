import { useEffect, useLayoutEffect, useRef, type FocusEvent } from 'react';

// A round that closes takes the boxes and Send away, and focus on one of them would fall to the page: it goes to the
// closed line instead. Spread `form` on the element around the boxes, and `line` on the closed line.
export function useClosedFocus(closed: boolean) {
  const form = useRef<HTMLFormElement>(null);
  const line = useRef<HTMLParagraphElement>(null);
  // Disabling a focused button blurs it with no new target, so that blur doesn't count as leaving.
  const focused = useRef(false);
  // Once focus is on anything else the guest has left the card, so nothing is pulled back.
  useEffect(() => {
    const onFocus = (event: globalThis.FocusEvent) => {
      if (!form.current?.contains(event.target as Node)) focused.current = false;
    };
    document.addEventListener('focusin', onFocus);
    return () => document.removeEventListener('focusin', onFocus);
  }, []);
  useLayoutEffect(() => {
    if (!closed || !focused.current) return;
    focused.current = false;
    line.current?.focus();
  }, [closed]);
  return {
    form: {
      ref: form,
      onFocus: () => {
        focused.current = true;
      },
      onBlur: (event: FocusEvent<HTMLFormElement>) => {
        const left = event.target as HTMLElement & { disabled?: boolean };
        if (event.relatedTarget === null && !left.disabled) focused.current = false;
      },
    },
    line: { ref: line, tabIndex: -1 },
  };
}
