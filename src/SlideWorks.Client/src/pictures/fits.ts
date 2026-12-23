// Does the picture fit, as it is on screen? (C6) Measured after every scale and transform, in screen pixels, which are
// the slot's pixels because the page draws the picture unscaled.
//   Text:   each HTML text node's Range rects and each SVG <text>'s box lie inside the picture and are not cut by an
//           ancestor that clips.
//   Size:   a text's font size times its on-screen scale is at least 20 px.
//   Shapes: only elements marked data-fit are measured (a card, a bar, a frame); a chart's grid and clip shapes may run
//           past the edge on purpose. ECharts and elkjs drawings are covered by their text.

const MIN_PX = 20;
// Sub-pixel layout and anti-aliasing leave edges a fraction off.
const SLACK = 1;
const QUOTE_LENGTH = 30;

type Box = { left: number; top: number; right: number; bottom: number };

const boxOf = (rect: DOMRect): Box => ({
  left: rect.left,
  top: rect.top,
  right: rect.right,
  bottom: rect.bottom,
});

const isInside = (inner: Box, outer: Box) =>
  inner.left >= outer.left - SLACK &&
  inner.top >= outer.top - SLACK &&
  inner.right <= outer.right + SLACK &&
  inner.bottom <= outer.bottom + SLACK;

const clips = (element: Element) => {
  const style = getComputedStyle(element);
  return style.overflowX !== 'visible' || style.overflowY !== 'visible';
};

// The ancestors between a node and the root (the root excluded: the picture's own edge is the first test) that cut off
// what runs past their box.
function clippingAncestors(start: Element, root: Element): Element[] {
  const found: Element[] = [];
  for (let up = start.parentElement; up !== null && up !== root; up = up.parentElement)
    if (clips(up)) found.push(up);
  return found;
}

// The on-screen size of one unit of font size: the transform's scale for SVG, the drawn over the laid-out width for HTML.
function screenScale(element: Element): number {
  if (element instanceof SVGGraphicsElement) {
    const matrix = element.getScreenCTM();
    return matrix === null ? 1 : Math.hypot(matrix.a, matrix.b);
  }
  if (element instanceof HTMLElement && element.offsetWidth > 0)
    return element.getBoundingClientRect().width / element.offsetWidth;
  return 1;
}

type Run = { element: Element; label: string; boxes: Box[] };

// Every drawn text: one entry per HTML text node (a box for each line) and one per SVG <text>.
function runsOf(root: HTMLElement): Run[] {
  const runs: Run[] = [];
  const seen = new Set<Element>();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    const parent = node.parentElement;
    const label = (node.textContent ?? '').trim();
    if (parent === null || label === '' || ['title', 'desc'].includes(parent.localName)) continue;
    if (parent instanceof SVGElement) {
      const text = parent.closest('text');
      if (text === null || seen.has(text)) continue;
      seen.add(text);
      const rect = text.getBoundingClientRect();
      if (rect.width > 0 || rect.height > 0)
        runs.push({
          element: text,
          label: text.textContent?.trim() ?? label,
          boxes: [boxOf(rect)],
        });
    } else {
      const range = document.createRange();
      range.selectNodeContents(node);
      const boxes = Array.from(range.getClientRects())
        .filter((rect) => rect.width > 0 || rect.height > 0)
        .map(boxOf);
      if (boxes.length > 0) runs.push({ element: parent, label, boxes });
    }
  }
  return runs;
}

const sentence = (label: string) =>
  `Too much for this picture: "${label.slice(0, QUOTE_LENGTH)}" doesn't fit. Use fewer or shorter entries, or a larger slot.`;

// The first thing that does not fit, worded for the agent, or undefined when the picture fits.
export function misfit(root: HTMLElement): string | undefined {
  const picture = boxOf(root.getBoundingClientRect());
  for (const run of runsOf(root)) {
    const clippers = clippingAncestors(run.element, root).map((el) =>
      boxOf(el.getBoundingClientRect()),
    );
    const inside = run.boxes.every(
      (box) => isInside(box, picture) && clippers.every((clip) => isInside(box, clip)),
    );
    if (!inside) return sentence(run.label);
    const size = parseFloat(getComputedStyle(run.element).fontSize) * screenScale(run.element);
    if (size < MIN_PX) return sentence(run.label);
  }
  for (const shape of root.querySelectorAll('[data-fit]')) {
    const box = boxOf(shape.getBoundingClientRect());
    if (!isInside(box, picture)) {
      const label = shape.textContent?.trim() || shape.getAttribute('data-fit') || 'a shape';
      return sentence(label);
    }
  }
  return undefined;
}
