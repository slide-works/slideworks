import type { Point, Rect } from './types';

// Where a group's title is drawn inside its frame, and how tall it is: a label keeps clear of it.
export const GROUP_TITLE = { x: 24, y: 14, height: 30 } as const;
const AIR = 12;
// Sideways, an arrow's head is about 8 px each side of its line, so the title keeps AIR_BESIDE from the line (10 px from the head)
// where there is room, and AIR where there is not.
const AIR_BESIDE = 18;

// An arrow's route as the stretches of the title's band it covers: [from, to] in x.
function covered(route: Point[], top: number, bottom: number, beside: number): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 1; i < route.length; i += 1) {
    const a = route[i - 1]!;
    const b = route[i]!;
    const y0 = Math.min(a.y, b.y) - AIR;
    const y1 = Math.max(a.y, b.y) + AIR;
    if (y1 > top && y0 < bottom)
      out.push([Math.min(a.x, b.x) - beside, Math.max(a.x, b.x) + beside]);
  }
  return out;
}

// The place of a frame's title: along its top (or its bottom) edge, at the left-most stretch no arrow crosses. `clear` is
// false when every stretch is crossed; the title then stays at the left.
export function placeTitle(
  frame: Rect,
  width: number,
  routes: Point[][],
  atBottom: boolean,
): { rect: Rect; clear: boolean } {
  const y = atBottom
    ? frame.y + frame.height - GROUP_TITLE.y - GROUP_TITLE.height
    : frame.y + GROUP_TITLE.y;
  const first = frame.x + GROUP_TITLE.x;
  const last = frame.x + frame.width - GROUP_TITLE.x - width;
  // With more air beside the arrows first; with the least when nothing else is clear.
  for (const beside of [AIR_BESIDE, AIR]) {
    const blocked = routes.flatMap((r) => covered(r, y, y + GROUP_TITLE.height, beside));
    for (let x = first; x <= last; x += 2) {
      if (!blocked.some(([from, to]) => x < to && from < x + width))
        return { rect: { x, y, width, height: GROUP_TITLE.height }, clear: true };
    }
  }
  return { rect: { x: first, y, width, height: GROUP_TITLE.height }, clear: false };
}
