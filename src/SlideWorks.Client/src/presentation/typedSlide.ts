import { useCallback, useRef, useState } from 'react';

// The longest slide number the keys listen for.
const MAX_DIGITS = 4;

// A slide number being typed, to be sent with Enter. digits is what a key handler reads, shown what the page draws.
export function useTypedSlide() {
  const digits = useRef('');
  const [shown, setShown] = useState('');
  const write = useCallback((value: string) => {
    digits.current = value.slice(-MAX_DIGITS);
    setShown(digits.current);
  }, []);
  return { digits, shown, write };
}

// Keys belong to an open dialog: nothing behind it may move.
export function dialogOpen(): boolean {
  return document.querySelector('dialog[open]') !== null;
}
