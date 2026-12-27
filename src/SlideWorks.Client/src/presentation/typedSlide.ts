import { useCallback, useEffect, useRef, useState } from 'react';

// The longest slide number the keys listen for.
const MAX_DIGITS = 4;
// How long a number waits for its next key.
const FORGET_MS = 3000;

// A slide number being typed, to be sent with Enter. digits is what a key handler reads, shown what the page draws.
// It is dropped when the slide changes by any means, and after a few seconds without a key: the room can see it.
export function useTypedSlide(slide: number | undefined) {
  const digits = useRef('');
  const timer = useRef<number>(undefined);
  const [shown, setShown] = useState('');
  const write = useCallback((value: string) => {
    window.clearTimeout(timer.current);
    digits.current = value.slice(-MAX_DIGITS);
    setShown(digits.current);
    if (digits.current === '') return;
    timer.current = window.setTimeout(() => {
      digits.current = '';
      setShown('');
    }, FORGET_MS);
  }, []);
  useEffect(() => () => write(''), [slide, write]);
  return { digits, shown, write };
}

// Keys belong to an open dialog: nothing behind it may move.
export function dialogOpen(): boolean {
  return document.querySelector('dialog[open]') !== null;
}
