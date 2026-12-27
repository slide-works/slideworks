import { useEffect, useLayoutEffect, useRef, type FocusEvent } from 'react';

// A round that closes takes the boxes and Send away, and focus on one of them would fall to the page: it goes to the
// closed line instead. A round that reopens takes that line away, and its focus goes to the question. Spread `form` on
// the element around the boxes, `line` on the closed line and `heading` on the question, which the sideways hint also
// focuses when it is put off (data-question-heading).
export function useClosedFocus(closed: boolean) {
  const form = useRef<HTMLFormElement>(null);
  const line = useRef<HTMLParagraphElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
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
    if (!focused.current) return;
    if (closed) line.current?.focus();
    // The line was removed with the focus on it.
    else if (document.activeElement === document.body) heading.current?.focus();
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
    heading: { ref: heading, tabIndex: -1, 'data-question-heading': true },
  };
}
