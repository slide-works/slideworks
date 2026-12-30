import { useEffect, useState } from 'react';

// How long the page takes no tap after the sheet has gone by itself: a tap meant for a tile, or the second tap of a
// double tap, would otherwise land on whatever was under it, Previous and Next among it.
const COVER_MS = 500;

// Whether the phone remote's Ask the room sheet is up, and whether the page under it is still covered. `can` is false
// once the sheet could not start a poll, which takes it away.
export function useAskSheet(can: boolean) {
  const [asked, setAsked] = useState(false);
  // The sheet was up at the last draw.
  const [drawn, setDrawn] = useState(false);
  const [covered, setCovered] = useState(false);
  if (asked && !can) setAsked(false);
  const asking = asked && can;
  // Set as the page draws, so no tap can land between the sheet and the cover.
  if (drawn !== asking) {
    setDrawn(asking);
    if (!asking) setCovered(true);
  }
  useEffect(() => {
    if (!covered) return;
    const timer = setTimeout(() => setCovered(false), COVER_MS);
    return () => clearTimeout(timer);
  }, [covered]);

  // The presenter closed it: they are looking at what is under it, so nothing covers that.
  const close = () => {
    setAsked(false);
    setDrawn(false);
  };
  useEffect(() => {
    if (!asking) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) close();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // close only sets state
  }, [asking]);

  return {
    asking,
    covered,
    open: () => setAsked(true),
    close,
    // Its poll has started.
    started: () => setAsked(false),
  };
}
