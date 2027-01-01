import { useLayoutEffect, useState, type RefObject } from 'react';
import type { Measure } from './slices';

// About the width of the head face, for the first render, before there is an element to read the face from.
const guess: Measure = (text, size) => text.length * size * 0.57;

// Measures a text in the face and weight the element is set in. A new function each time a face arrives (a Thai one
// loads only once some Thai is drawn), so what was sized by the fallback is sized again.
export function useMeasure(ref: RefObject<Element | null>): Measure {
  const [measure, setMeasure] = useState<Measure>(() => guess);

  useLayoutEffect(() => {
    const element = ref.current;
    const context = document.createElement('canvas').getContext('2d');
    if (!element || !context) return;
    const read = () => {
      const { fontFamily, fontWeight } = getComputedStyle(element);
      setMeasure(() => (text: string, size: number) => {
        context.font = `${fontWeight} ${size}px ${fontFamily}`;
        return context.measureText(text).width;
      });
    };
    read();
    void document.fonts.ready.then(read);
    document.fonts.addEventListener('loadingdone', read);
    return () => document.fonts.removeEventListener('loadingdone', read);
  }, [ref]);

  return measure;
}
