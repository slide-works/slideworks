import { useLayoutEffect, type RefObject } from 'react';

// Shows a popover="manual" panel by its button, in the top layer, so that no scroll box around them can cut it off:
// from the button's right edge, under it, or over it when there is no room below, and always inside the screen.
export function useAnchoredPopover(
  open: boolean,
  toggleRef: RefObject<HTMLElement | null>,
  panelRef: RefObject<HTMLElement | null>,
) {
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!open || !panel) return;
    panel.showPopover();
    const place = () => {
      const button = toggleRef.current!.getBoundingClientRect();
      const { offsetWidth: width, offsetHeight: height } = panel;
      const right = document.documentElement.clientWidth - 8;
      const bottom = window.innerHeight - 8;
      const below = button.bottom + 4;
      const top = below + height <= bottom ? below : Math.min(button.top - 4, bottom) - height;
      panel.style.left = `${Math.max(8, Math.min(button.right, right) - width)}px`;
      panel.style.top = `${Math.max(8, top)}px`;
    };
    place();
    const resized = new ResizeObserver(place);
    resized.observe(panel);
    window.addEventListener('resize', place);
    document.addEventListener('scroll', place, true);
    return () => {
      resized.disconnect();
      window.removeEventListener('resize', place);
      document.removeEventListener('scroll', place, true);
    };
  }, [open, toggleRef, panelRef]);
}
