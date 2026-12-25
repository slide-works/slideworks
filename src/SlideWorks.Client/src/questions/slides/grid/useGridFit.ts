import { useCallback, useLayoutEffect, useRef, useState } from 'react';

// The height the frame's footer takes from the body once there is live data.
const FOOTER = 70;
// A body with at least this much room is under a one-line question: the plot is drawn taller.
const TALL_FROM = 570;
// The sizes are in GridBody.module.css, one set per step. Up to five ideas start at the design's size, more at the
// third. The last two steps keep the smallest text (20 px) and widen the list, so the plot narrows.
const DENSE_FROM = 6;
const DENSE_STEP = 2;
const PLOT_WIDTHS = [1000, 1000, 1000, 1000, 1000, 900, 800];

// Steps the list's size down until it is no taller than the slide's body, as ResultRows does, and says how large the
// plot beside it is. It measures in layout px, so the slide's scale (the player, a thumbnail) changes nothing. With no
// live data there is no footer yet; its height is kept back all the same, so the sizes are the live slide's.
export function useGridFit(live: boolean) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: PLOT_WIDTHS[0], tall: false });
  const reserve = live ? 0 : FOOTER;

  const fit = useCallback(() => {
    const block = box.current;
    const list = block?.querySelector('ol');
    const body = block?.parentElement?.clientHeight ?? 0;
    // Not laid out yet: the observer asks again once the body has a size.
    if (!block || !list || body === 0) return;
    const room = body - reserve;
    let step = list.children.length >= DENSE_FROM ? DENSE_STEP : 0;
    block.dataset.step = String(step);
    while (step < PLOT_WIDTHS.length - 1 && list.offsetHeight > room) {
      block.dataset.step = String(++step);
    }
    const width = PLOT_WIDTHS[step];
    const tall = room >= TALL_FROM;
    setSize((now) => (now.width === width && now.tall === tall ? now : { width, tall }));
  }, [reserve]);

  // Before the first paint and after every render.
  useLayoutEffect(() => fit());

  // The body's height changes without a render when the question above shrinks to its lines, and a font that arrives
  // changes how wide the same texts are.
  useLayoutEffect(() => {
    const room = box.current?.parentElement;
    if (!room) return;
    const observer = new ResizeObserver(fit);
    observer.observe(room);
    document.fonts.addEventListener('loadingdone', fit);
    return () => {
      observer.disconnect();
      document.fonts.removeEventListener('loadingdone', fit);
    };
  }, [fit]);

  return { box, ...size };
}
