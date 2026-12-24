// Does the picture fit, as it is on screen? (C6) Measured after every scale and transform, in screen pixels, which are
// the slot's pixels because the page draws the picture unscaled.
//   Text:   each HTML text node's Range rects and each SVG <text>'s box lie inside the picture and are not cut by an
//           ancestor that clips, the element that holds the text included.
//   Size:   a text's font size times its on-screen scale (the transforms from its element up to the picture) is at
//           least 20 px.
//   Drawn:  text that is not drawn (hidden, or cut to nothing, as words kept for screen readers are) is not measured.
//   Shapes: only elements marked data-fit are measured (a card, a bar, a frame); a chart's grid and clip shapes may run
//           past the edge on purpose. ECharts and elkjs drawings are covered by their text.

const MIN_PX = 20;
// Sub-pixel layout and anti-aliasing leave edges a fraction off.
const SLACK = 1;
const QUOTE_LENGTH = 30;
// A turned text's scale comes out a hair under 1.
const TOLERANCE = 0.01;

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

// The elements from the one that holds a text up to the root (the root excluded: the picture's own edge is the first
// test). The element that directly holds the text is the first.
function ancestorsOf(start: Element, root: Element): Element[] {
  const found: Element[] = [];
  for (let up: Element | null = start; up !== null && up !== root; up = up.parentElement)
    found.push(up);
  return found;
}

// A clip-path inset() that leaves nothing: its sides take 100% or more of the width or of the height. Anything it
// cannot read as percentages counts as drawn, so text is measured rather than skipped.
function insetLeavesNothing(clipPath: string): boolean {
  const match = /^inset\(([^)]*?)(\s+round\s.*)?\)$/.exec(clipPath.trim());
  if (match === null) return false;
  const sides = (match[1] ?? '').trim().split(/\s+/);
  if (
    sides.length < 1 ||
    sides.length > 4 ||
    !sides.every((side) => side.endsWith('%') || parseFloat(side) === 0)
  )
    return false;
  const [top = 0, right = top, bottom = top, left = right] = sides.map(parseFloat);
  return top + bottom >= 100 || left + right >= 100;
}

// The words kept for screen readers are in the page but not drawn: clipped to a box of 1 px or less in both directions,
// or cut away by clip or clip-path. A label squeezed to nothing in one direction only is drawn badly, which is a fault.
function isNotDrawn(chain: Element[]): boolean {
  // Visibility is inherited, so the element that holds the text has the last word: a visible child of a hidden parent is
  // drawn.
  if (chain[0] !== undefined && getComputedStyle(chain[0]).visibility !== 'visible') return true;
  let opacity = 1;
  for (const element of chain) opacity *= Number(getComputedStyle(element).opacity);
  if (opacity === 0) return true;
  return chain.some((element) => {
    const style = getComputedStyle(element);
    if (style.display === 'none') return true;
    if (/^rect\(\s*0(px)?[ ,]+0(px)?[ ,]+0(px)?[ ,]+0(px)?\s*\)$/.test(style.clip)) return true;
    if (insetLeavesNothing(style.clipPath)) return true;
    if (!clips(element)) return false;
    const rect = element.getBoundingClientRect();
    return rect.width <= 1 && rect.height <= 1;
  });
}

// The scale of one CSS transform property, as the smaller of its two axes: text squashed in one direction is as small
// as the squash. A turn leaves both axes alone.
function transformScale(element: Element): number {
  const style = getComputedStyle(element);
  const matrix = style.transform === 'none' ? new DOMMatrix() : new DOMMatrix(style.transform);
  const own = Math.min(Math.hypot(matrix.a, matrix.b), Math.hypot(matrix.c, matrix.d));
  // The individual `scale` property is applied on top of `transform`: one value, or x then y.
  const [x = 1, y = x] = style.scale === 'none' ? [] : style.scale.split(' ').map(Number);
  // `zoom` shrinks the text without a transform.
  return own * Math.min(x, y) * (Number(style.zoom) || 1);
}

// The on-screen size of one unit of font size: the SVG's own matrix, or for HTML the scales of the CSS transforms from
// the text's element up to the picture. Not the drawn over the laid-out width: offsetWidth is rounded, and a turned
// text has its height as its width.
function screenScale(element: Element, chain: Element[]): number {
  if (element instanceof SVGGraphicsElement) {
    const matrix = element.getScreenCTM();
    return matrix === null
      ? 1
      : Math.min(Math.hypot(matrix.a, matrix.b), Math.hypot(matrix.c, matrix.d));
  }
  return chain.reduce((scale, up) => scale * transformScale(up), 1);
}

// `sized` are the elements whose font size is the text's: the element of an HTML node, each tspan or text of an SVG one.
type Run = { element: Element; label: string; boxes: Box[]; sized: Element[] };

// Every drawn text: one entry per HTML text node (a box for each line) and one per SVG <text>.
function runsOf(root: HTMLElement): Run[] {
  const runs: Run[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    const parent = node.parentElement;
    const label = (node.textContent ?? '').trim();
    if (parent === null || label === '' || ['title', 'desc'].includes(parent.localName)) continue;
    if (parent instanceof SVGElement) {
      const text = parent.closest('text');
      if (text === null) continue;
      const known = runs.find((run) => run.element === text);
      if (known !== undefined) {
        known.sized.push(parent);
        continue;
      }
      const rect = text.getBoundingClientRect();
      if (rect.width > 0 || rect.height > 0)
        runs.push({
          element: text,
          label: text.textContent?.trim() ?? label,
          boxes: [boxOf(rect)],
          sized: [parent],
        });
    } else {
      const range = document.createRange();
      range.selectNodeContents(node);
      const boxes = Array.from(range.getClientRects())
        .filter((rect) => rect.width > 0 || rect.height > 0)
        .map(boxOf);
      if (boxes.length > 0) runs.push({ element: parent, label, boxes, sized: [parent] });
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
    const chain = ancestorsOf(run.element, root);
    if (isNotDrawn(chain)) continue;
    const clippers = chain.filter(clips).map((el) => boxOf(el.getBoundingClientRect()));
    const inside = run.boxes.every(
      (box) => isInside(box, picture) && clippers.every((clip) => isInside(box, clip)),
    );
    if (!inside) return sentence(run.label);
    const scale = screenScale(run.element, chain);
    if (
      run.sized.some((el) => parseFloat(getComputedStyle(el).fontSize) * scale < MIN_PX - TOLERANCE)
    )
      return sentence(run.label);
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
