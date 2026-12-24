import { fitImage, type Size } from '../screens/fitImage';
import { linesOf, widthOf } from '../screens/words';

// Where everything of a browser picture goes, in px (SW-1649). Notes sit beside the window in a wide slot and under it in
// a narrow one. The notes' room is reserved from their text, estimated high, and the window and screenshot get what is
// left: nothing is shrunk to make text fit, and a picture with too much in it runs past its slot, which the page refuses.
export const INSET = 24;
export const GAP = 48;
export const DOT = 40;
export const NOTE_SIZE = 22;
export const NOTE_LINE = 1.35;
export const NOTE_GAP = 20;
// The most room the notes' texts get beside the window; they take only what the longest needs.
export const NOTES_WIDTH = 600;
export const BAR = 56;
export const ADDRESS_SIZE = 20;
export const ADDRESS_LINE = 1.4;
// The slots from this wide put the notes beside the window.
export const WIDE_FROM = 1200;
// The window never gets less than this much screenshot: under it the picture is refused rather than drawn as a sliver.
const MIN_SHOT = 240;
// The window's three dots are 58 px wide; the address keeps 16 px clear of them, and the same on the right to stay in the
// middle. What the bar keeps beside the address is its padding and that.
export const DOTS_WIDTH = 74;
const BAR_SIDES = 2 * (20 + DOTS_WIDTH);
const PILL_PAD = 16;
// A window is never narrower than this, so a tall, narrow screenshot still has room for its address bar.
export const MIN_FRAME = 480;

export type Layout = {
  sideBySide: boolean;
  notesWidth: number;
  notesHeight: number;
  frame: { width: number; height: number; bar: number; image: Size };
};

export const noteTextWidth = (notesWidth: number) => notesWidth - DOT - 16;

// The room the notes need, estimated high: their longest text on one line and its number, at most `most`.
export const notesWidthOf = (texts: readonly string[], most: number) =>
  Math.min(
    most,
    Math.ceil(DOT + 16 + Math.max(0, ...texts.map((text) => widthOf(text, NOTE_SIZE)))),
  );

export function notesHeightOf(texts: readonly string[], notesWidth: number): number {
  if (texts.length === 0) return 0;
  const rows = texts.map((text) =>
    Math.max(DOT, linesOf(text, NOTE_SIZE, noteTextWidth(notesWidth)) * NOTE_SIZE * NOTE_LINE),
  );
  return rows.reduce((sum, row) => sum + row, 0) + NOTE_GAP * (texts.length - 1);
}

const frameWidthOf = (image: Size, available: number) =>
  Math.max(image.width + 2, Math.min(MIN_FRAME, available));

export function layoutBrowser(input: {
  width: number;
  height: number;
  natural: Size;
  address?: string;
  notes: readonly string[];
}): Layout {
  const { width, height, natural, address, notes } = input;
  const sideBySide = width >= WIDE_FROM;
  const hasNotes = notes.length > 0;
  const notesWidth = hasNotes
    ? notesWidthOf(notes, sideBySide ? NOTES_WIDTH : width - 2 * INSET)
    : 0;
  const notesHeight = notesHeightOf(notes, notesWidth);
  const area = {
    width: sideBySide && hasNotes ? width - 2 * INSET - NOTES_WIDTH - GAP : width - 2 * INSET,
    height: !sideBySide && hasNotes ? height - 2 * INSET - notesHeight - GAP : height - 2 * INSET,
  };
  // The address may wrap in a narrow window, which makes the bar taller and the screenshot smaller, and so the window
  // narrower: settled in a few rounds (the bar only grows).
  let bar = BAR;
  let image = fitImage(natural, {
    width: area.width - 2,
    height: Math.max(MIN_SHOT, area.height - bar - 2),
  });
  for (let round = 0; round < 4 && address !== undefined; round += 1) {
    const pill = Math.max(60, frameWidthOf(image, area.width) - BAR_SIDES) - 2 * PILL_PAD;
    const next = Math.max(
      BAR,
      Math.ceil(linesOf(address, ADDRESS_SIZE, pill) * ADDRESS_SIZE * ADDRESS_LINE) + 24,
    );
    if (next === bar) break;
    bar = next;
    image = fitImage(natural, {
      width: area.width - 2,
      height: Math.max(MIN_SHOT, area.height - bar - 2),
    });
  }
  return {
    sideBySide,
    notesWidth,
    notesHeight,
    frame: { width: frameWidthOf(image, area.width), height: image.height + bar + 2, bar, image },
  };
}
