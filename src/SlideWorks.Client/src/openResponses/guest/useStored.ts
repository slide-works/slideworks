import { useEffect, useRef } from 'react';

// Tells a card's caller whether this phone has an entry stored, and false once the card leaves the screen.
export function useStored(stored: boolean, onStored: ((stored: boolean) => void) | undefined) {
  // The newest callback, so a caller that passes a new one on each render is told nothing twice.
  const tell = useRef(onStored);
  useEffect(() => {
    tell.current = onStored;
  });
  useEffect(() => {
    tell.current?.(stored);
  }, [stored]);
  useEffect(() => () => tell.current?.(false), []);
}
