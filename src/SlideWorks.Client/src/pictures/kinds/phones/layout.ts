import { fitImage, type Size } from '../screens/fitImage';
import { linesOf } from '../screens/words';

// Where the phones of a phones picture go, in px (SW-1649). One plain frame, the same for each screen: a bezel of the
// ink colour round a screen of a fixed shape. A screenshot of another shape is fitted whole inside that screen.
export const INSET = 24;
export const GAP = 24;
export const BEZEL = 12;
// Height over width of a phone, bezel included.
export const SHAPE = 2.05;
export const CAPTION_SIZE = 22;
export const CAPTION_LINE = 1.3;
export const CAPTION_GAP = 16;
// Room round the highlighted phone for its ring.
export const RING = 6;
// A phone and its caption take no more room than this, so phones in a wide slot stand together, not far apart.
export const CELL_MAX = 360;

export type Layout = {
  cell: number;
  phone: Size;
  screen: Size;
  caption: number;
  images: Size[];
};

export function layoutPhones(input: {
  width: number;
  height: number;
  captions: readonly (string | undefined)[];
  naturals: readonly Size[];
}): Layout {
  const { width, height, captions, naturals } = input;
  const count = naturals.length;
  const cell = Math.min(CELL_MAX, (width - 2 * INSET - (count - 1) * GAP) / count);
  // The room every caption gets is that of the longest, so the phones line up.
  const rows = Math.max(
    0,
    ...captions.map((text) => (text === undefined ? 0 : linesOf(text, CAPTION_SIZE, cell))),
  );
  const caption = rows === 0 ? 0 : Math.ceil(rows * CAPTION_SIZE * CAPTION_LINE) + CAPTION_GAP;
  const room = height - 2 * INSET - caption - 2 * RING;
  const phoneHeight = Math.floor(Math.min(room, (cell - 2 * RING) * SHAPE));
  const phone = { width: Math.floor(phoneHeight / SHAPE), height: phoneHeight };
  const screen = { width: phone.width - 2 * BEZEL, height: phone.height - 2 * BEZEL };
  return { cell, phone, screen, caption, images: naturals.map((n) => fitImage(n, screen)) };
}
