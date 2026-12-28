import { undrawnOf } from './undrawn';
import { BLOCK_ATTRIBUTE, bodyOf, insideBlock, scaleOf, textNodesOf, textStart } from './textRuns';

// The safe area on the 1920 × 1080 canvas, in whole pixels (D9): nothing of the layout's own may
// stand outside it.
export const SAFE_AREA = { left: 120, right: 1800, top: 150, bottom: 996 } as const;

const MAX_FINDINGS = 20;
// A box within half a pixel of the edge is inside: boxes are fractional, the figures are whole.
const SLACK = 0.5;

export type Box = { left: number; top: number; right: number; bottom: number };

// One thing outside the safe area: its class (or the start of its text), its box in whole canvas
// pixels, and both as one line. `box` is null when the layout could not be measured at all.
export type OverflowItem = { element: string | null; box: Box | null; message: string };

const leaves = ({ left, top, right, bottom }: Box): boolean =>
  left < SAFE_AREA.left - SLACK ||
  top < SAFE_AREA.top - SLACK ||
  right > SAFE_AREA.right + SLACK ||
  bottom > SAFE_AREA.bottom + SLACK;

const itemOf = (element: string, raw: Box): OverflowItem => {
  const box = {
    left: Math.round(raw.left),
    top: Math.round(raw.top),
    right: Math.round(raw.right),
    bottom: Math.round(raw.bottom),
  };
  const message = `${element} at x ${box.left}–${box.right}, y ${box.top}–${box.bottom}`;
  return { element, box, message };
};

const unmeasured = (message: string): OverflowItem[] => [{ element: null, box: null, message }];

// Where the layout's own elements and text stand outside the safe area, as "<class or text> at x
// a–b, y c–d" in canvas pixels, at most 20. `frame` is the slide frame, drawn at any scale: boxes are
// divided by its width over 1920. Only what is under the layout's own wrapper counts, so the
// frame's footer, tracker and progress bar are never listed. A built-in block counts as one box (its outer rect). A box the layout's root clips still
// counts: the browser reports the box, not what is left visible.
export function overflowItemsOf(frame: HTMLElement): OverflowItem[] {
  const body = bodyOf(frame);
  if (body === null) return unmeasured(undrawnOf(frame, 'maximum') ?? 'The layout was not drawn');
  const origin = frame.getBoundingClientRect();
  if (origin.width <= 0 || origin.height <= 0) {
    return unmeasured('The layout was not measured: its frame has no size');
  }
  const scale = scaleOf(frame);
  const canvas = (rect: DOMRect): Box => ({
    left: (rect.left - origin.left) / scale,
    top: (rect.top - origin.top) / scale,
    right: (rect.right - origin.left) / scale,
    bottom: (rect.bottom - origin.top) / scale,
  });
  const found: OverflowItem[] = [];
  const add = (what: string, rect: DOMRect) => {
    if (rect.width <= 0 || rect.height <= 0 || found.length >= MAX_FINDINGS) return;
    const box = canvas(rect);
    if (leaves(box)) found.push(itemOf(what, box));
  };

  // A built-in block (or image) clips itself by design: its outer box is the one box that counts, and
  // neither its descendants nor their text are walked. Contrast still reads inside blocks.
  for (const element of body.querySelectorAll('*')) {
    if (insideBlock(element)) continue;
    const name = element.classList.item(0) ?? element.tagName.toLowerCase();
    add(name, element.getBoundingClientRect());
  }
  for (const node of textNodesOf(body)) {
    if (
      node.parentElement !== null &&
      (insideBlock(node.parentElement) || node.parentElement.hasAttribute(BLOCK_ATTRIBUTE))
    )
      continue;
    const range = node.ownerDocument.createRange();
    range.selectNodeContents(node);
    for (const rect of range.getClientRects()) add(textStart(node.textContent ?? ''), rect);
  }
  return found.slice(0, MAX_FINDINGS);
}

// The same findings as lines, as the review page lists them.
export const overflowOf = (frame: HTMLElement): string[] =>
  overflowItemsOf(frame).map(({ message }) => message);
