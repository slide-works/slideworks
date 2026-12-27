// What the card scrolls in, if anything. In one pane nothing does: the page scrolls.
export function scrollerOf(el: Element): Element | null {
  for (let at = el.parentElement; at; at = at.parentElement)
    if (/auto|scroll/.test(getComputedStyle(at).overflowY)) return at;
  return null;
}

// The height that what sticks, and what is under it, can show in: the card's own box, or else the screen less what is
// above where it sticks and the pinned reactions and tabs, which the card names as the page's scroll padding.
export function roomFor(sticks: Element, scroller: Element | null): number {
  if (scroller) return scroller.clientHeight;
  const page = document.scrollingElement ?? document.documentElement;
  const pinned = parseFloat(getComputedStyle(document.documentElement).scrollPaddingBottom) || 0;
  const above = parseFloat(getComputedStyle(sticks).top) || 0;
  return page.clientHeight - above - pinned;
}
