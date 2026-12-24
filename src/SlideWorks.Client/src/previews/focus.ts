// Where focus goes when the slide that had it, or was to get it back, can't have it any more.

const slideTarget = (tile: Element) => tile.querySelector('button') ?? (tile as HTMLElement);

// The slide with this number, or the nearest one left, or else the page's heading.
export function focusSlide(root: Element, number: number) {
  const tiles = [...root.querySelectorAll<HTMLElement>('[data-slide]')];
  const tile = tiles.filter((other) => Number(other.dataset.slide) <= number).at(-1) ?? tiles[0];
  (tile ? slideTarget(tile) : root.querySelector('h1'))?.focus();
}

// Refs for what a new drawing can take away. React detaches them while the element is still on the page, so whether it
// has the focus can still be asked. Both are stable functions: they run when their element goes, not on every render.

// A slide that leaves the page hands focus to the slide before it, or to the heading when it was the first.
export function handsOnFromSlide(tile: HTMLElement | null) {
  if (tile === null) return;
  return () => {
    if (!tile.contains(document.activeElement)) return;
    const before = tile.previousElementSibling;
    const root = tile.parentElement?.parentElement;
    (before ? slideTarget(before) : root?.querySelector('h1'))?.focus();
  };
}

// A slide's button that goes because the slide is being drawn again hands focus to the slide itself.
export function handsOnFromButton(button: HTMLButtonElement | null) {
  if (button === null) return;
  return () => {
    if (document.activeElement === button) button.closest<HTMLElement>('[data-slide]')?.focus();
  };
}
