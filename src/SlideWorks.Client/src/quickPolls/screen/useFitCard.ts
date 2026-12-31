import { useCallback, useLayoutEffect, useRef } from 'react';
import { largestFit } from '../../slides/useFitText';

// The question's size, in canvas px: up to 120 characters on two lines, never under the floor to get there.
const START = 58;
const FLOOR = 40;
const LINE_HEIGHT = 1.12;

// Where the results don't fit the height the question leaves, the card steps down: at each step the question is no
// larger than this, and the labels, rows and gaps are smaller (data-step in QuickOverlay.module.css).
const STEPS = [START, 34, 30, 26];

// Fits the big card to its question and results. After every render, and again when the card's width changes (the
// countdown's ring takes room from it) or a font arrives. It measures in layout px, so the slide's scale changes
// nothing. The results overflow downwards only (safe center), so their scroll height tells.
// Returns the card's ref.
export function useFitCard() {
  const card = useRef<HTMLElement>(null);

  const fit = useCallback(() => {
    const root = card.current;
    const results = root?.querySelector<HTMLElement>('[data-results]');
    if (!root || !results || root.offsetWidth === 0) return;
    const question = root.querySelector('h2');
    root.dataset.step = '0';
    let size = START;
    if (question !== null) {
      size = largestFit(START, FLOOR, (candidate) => {
        question.style.fontSize = `${candidate}px`;
        return question.offsetHeight <= 2 * LINE_HEIGHT * candidate + 1;
      });
      question.style.fontSize = `${size}px`;
    }
    for (let step = 1; step < STEPS.length; step++) {
      if (results.scrollHeight <= results.clientHeight + 1) return;
      root.dataset.step = String(step);
      if (question !== null) question.style.fontSize = `${Math.min(size, STEPS[step])}px`;
    }
  }, []);

  useLayoutEffect(() => fit());

  useLayoutEffect(() => {
    const root = card.current;
    if (root === null) return;
    const observer = new ResizeObserver(fit);
    observer.observe(root);
    document.fonts.addEventListener('loadingdone', fit);
    void document.fonts.ready.then(fit);
    return () => {
      observer.disconnect();
      document.fonts.removeEventListener('loadingdone', fit);
    };
  }, [fit]);

  return card;
}
