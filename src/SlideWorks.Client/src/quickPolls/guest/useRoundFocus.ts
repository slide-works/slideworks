import { useEffect, useLayoutEffect, useRef, type FocusEvent } from 'react';

// Keeps focus on a card that a new round replaces. Spread what it returns on an element that outlives the rounds: when
// the card held the focus and a new round takes it away, the new question (data-question-heading) gets it. A Rating's or
// Number's new card arrives a render after the round, so the element is watched until the next one.
export function useRoundFocus(round: string | null) {
  const box = useRef<HTMLDivElement>(null);
  // Whether focus is in the card, or was when what held it was removed or disabled.
  const held = useRef(false);
  const shown = useRef(round);
  useEffect(() => {
    const onFocus = (event: globalThis.FocusEvent) => {
      if (!box.current?.contains(event.target as Node)) held.current = false;
    };
    document.addEventListener('focusin', onFocus);
    return () => document.removeEventListener('focusin', onFocus);
  }, []);
  useLayoutEffect(() => {
    if (shown.current === round) return;
    shown.current = round;
    const root = box.current!;
    const question = () => root.querySelector<HTMLElement>('[data-question-heading]');
    if (held.current) question()?.focus({ preventScroll: true });
    const observer = new MutationObserver(() => {
      if (held.current && document.activeElement === document.body)
        question()?.focus({ preventScroll: true });
    });
    observer.observe(root, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [round]);
  return {
    ref: box,
    onFocus: () => {
      held.current = true;
    },
    onBlur: (event: FocusEvent) => {
      const left = event.target as HTMLElement & { disabled?: boolean };
      if (event.relatedTarget === null && !left.disabled) held.current = false;
    },
  };
}
