export type Point = { x: number; y: number };

// The least free space between two dots' edges, in px.
export const DOT_GAP = 4;

type Box = { width: number; height: number };

// Where the numbered dots sit (SW-1649): each as close as it can to the point it names, whole inside the box, and no two
// closer than a diameter and a gap, so every number can be read. Points and results are the dots' centres in px. Dots
// that are far from the others stay on their point. A crowd of them is laid out as one block of rows and columns,
// centred on where they were, and in the order of their points: along the way the crowd mostly lies (left to right, or
// top to bottom), notes on one point in the order of their numbers. A line of dots that is too long for the box
// continues in a second line beside it. Undefined when even that block does not fit the box.
export const spreadDots = (
  points: readonly Point[],
  box: Box,
  radius: number,
): Point[] | undefined => layOutDots(points, box, radius)?.dots;

// A dot moved this far from its place gets a line to a small mark at the place itself, from NUMBER_CLEAR px from the dot's
// centre (clear of its number) to the mark, whose radius is MARK. The lines and marks are drawn over the dots.
export const LEADER_FROM = 10;
export const MARK = 5;
export const NUMBER_CLEAR = 13;

const distanceToSegment = (p: Point, a: Point, b: Point) => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  const t =
    length === 0 ? 0 : Math.min(Math.max(((p.x - a.x) * dx + (p.y - a.y) * dy) / length, 0), 1);
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
};

// How the leaders of the moved dots, each with its mark, come too near the other dots' centres: how many pairs come within
// `clear` px, and by how much in all. A leader is drawn from `NUMBER_CLEAR` px from its own dot to the mark.
export function leaderFaults(
  dots: readonly Point[],
  places: readonly Point[],
  clear: number = NUMBER_CLEAR,
): { count: number; shortfall: number } {
  let count = 0;
  let shortfall = 0;
  dots.forEach((dot, i) => {
    const place = places[i]!;
    const distance = Math.hypot(dot.x - place.x, dot.y - place.y);
    if (distance <= LEADER_FROM) return;
    const from =
      distance > NUMBER_CLEAR + MARK
        ? {
            x: dot.x + ((place.x - dot.x) * NUMBER_CLEAR) / distance,
            y: dot.y + ((place.y - dot.y) * NUMBER_CLEAR) / distance,
          }
        : undefined;
    dots.forEach((other, j) => {
      if (j === i) return;
      const near = Math.min(
        Math.hypot(other.x - place.x, other.y - place.y) - MARK,
        from === undefined ? Infinity : distanceToSegment(other, from, place),
      );
      if (near < clear - 0.001) {
        count += 1;
        shortfall += clear - near;
      }
    });
  });
  return { count, shortfall };
}

// The same, with the groups of dots that were laid out together, each a list of indexes into the notes. Where the lines
// and marks of the moved dots would pass within NUMBER_CLEAR of another dot's centre (a row of icons moved along its own
// line, with every mark and line in it), the crowd is moved sideways to its line, the least that clears them, to
// whichever side has room; where nothing is crowded this way, the dots stay where they were laid.
export function layOutDots(
  points: readonly Point[],
  box: Box,
  radius: number,
): { dots: Point[]; groups: number[][] } | undefined {
  const laid = layOutDotsAlong(points, box, radius);
  if (laid === undefined || leaderFaults(laid.dots, points).count === 0) return laid;
  const apart = 2 * radius + DOT_GAP;
  const dots = laid.dots.map((d) => ({ ...d }));
  for (const group of laid.groups) {
    if (group.length < 2) continue;
    // The way the crowd lies, as layOut took it (from the points inside the box); it moves across that.
    const inside = (i: number, axis: 'x' | 'y') =>
      Math.min(
        Math.max(points[i]![axis], radius),
        (axis === 'x' ? box.width : box.height) - radius,
      );
    const spreadOf = (axis: 'x' | 'y') =>
      Math.max(...group.map((i) => inside(i, axis))) -
      Math.min(...group.map((i) => inside(i, axis)));
    const side = spreadOf('x') >= spreadOf('y') ? 'y' : 'x';
    const size = side === 'y' ? box.height : box.width;
    const base = group.map((i) => dots[i]![side]);
    const lowest = Math.min(...base);
    const highest = Math.max(...base);
    const fits = (shift: number) => {
      if (lowest + shift < radius - 0.001 || highest + shift > size - radius + 0.001) return false;
      group.forEach((i, k) => (dots[i]![side] = base[k]! + shift));
      return dots.every((a, i) =>
        group.includes(i)
          ? true
          : dots.every(
              (b, j) => !group.includes(j) || Math.hypot(a.x - b.x, a.y - b.y) >= apart - 0.001,
            ),
      );
    };
    let best: { shift: number; count: number; shortfall: number } | undefined;
    let clear: number | undefined;
    // First with a few px to spare, then exactly the rule, then the least bad.
    for (const wanted of [NUMBER_CLEAR + 3, NUMBER_CLEAR]) {
      for (let step = 0; step <= Math.ceil(size) && clear === undefined; step += 1)
        for (const shift of step === 0 ? [0] : [step, -step])
          if (fits(shift) && leaderFaults(dots, points, wanted).count === 0) {
            best = { shift, count: 0, shortfall: 0 };
            clear = wanted;
            break;
          }
      if (clear !== undefined) break;
    }
    if (best === undefined)
      for (let step = 0; step <= Math.ceil(size); step += 1)
        for (const shift of step === 0 ? [0] : [step, -step]) {
          if (!fits(shift)) continue;
          const found = leaderFaults(dots, points);
          if (
            best === undefined ||
            found.count < best.count ||
            (found.count === best.count && found.shortfall < best.shortfall - 0.001)
          )
            best = { shift, ...found };
        }
    group.forEach((i, k) => (dots[i]![side] = base[k]! + (best?.shift ?? 0)));
  }
  return { dots, groups: laid.groups };
}

export function layOutDotsAlong(
  points: readonly Point[],
  box: Box,
  radius: number,
): { dots: Point[]; groups: number[][] } | undefined {
  const apart = 2 * radius + DOT_GAP;
  const room = { x: box.width - 2 * radius, y: box.height - 2 * radius };
  if (points.length > 0 && (room.x < 0 || room.y < 0)) return undefined;
  const start = points.map((p) => ({
    x: Math.min(Math.max(p.x, radius), box.width - radius),
    y: Math.min(Math.max(p.y, radius), box.height - radius),
  }));
  // Dots within a dot and a gap of each other, one after another, are a crowd and are laid out together; crowds whose
  // blocks then touch are made one, until none touch.
  let groups = crowdsOf(start, apart);
  for (;;) {
    const placed = start.map((p) => ({ ...p }));
    for (const group of groups) {
      if (group.length === 1) continue;
      const laid = layOut(
        group.map((index) => ({ index, ...start[index]! })),
        room,
        radius,
        apart,
      );
      if (laid === undefined) return undefined;
      for (const [index, at] of laid) placed[index] = at;
    }
    const touching = firstTouch(groups, placed, apart);
    if (touching === undefined) return { dots: placed, groups };
    const [a, b] = touching;
    groups = [...groups.filter((_, i) => i !== a && i !== b), [...groups[a]!, ...groups[b]!]];
  }
}

// The dots that lie within `apart` of one another, one after another, as groups of indexes.
function crowdsOf(points: readonly Point[], apart: number): number[][] {
  const groups: number[][] = points.map((_, index) => [index]);
  for (let i = 0; i < points.length; i += 1)
    for (let j = i + 1; j < points.length; j += 1) {
      if (Math.hypot(points[i]!.x - points[j]!.x, points[i]!.y - points[j]!.y) >= apart) continue;
      const a = groups.findIndex((g) => g.includes(i));
      const b = groups.findIndex((g) => g.includes(j));
      if (a === b) continue;
      groups[a]!.push(...groups[b]!);
      groups.splice(b, 1);
    }
  return groups;
}

function firstTouch(
  groups: readonly (readonly number[])[],
  placed: readonly Point[],
  apart: number,
): [number, number] | undefined {
  for (let a = 0; a < groups.length; a += 1)
    for (let b = a + 1; b < groups.length; b += 1)
      for (const i of groups[a]!)
        for (const j of groups[b]!)
          if (Math.hypot(placed[i]!.x - placed[j]!.x, placed[i]!.y - placed[j]!.y) < apart - 0.001)
            return [a, b];
  return undefined;
}

type Member = Point & { index: number };

// A group as one block of dots a dot-and-gap apart, in the order of its points, centred on their middle and moved
// inside the box.
function layOut(
  members: Member[],
  room: Point,
  radius: number,
  apart: number,
): Map<number, Point> | undefined {
  const across = spread(members, 'x') >= spread(members, 'y');
  const along = across ? 'x' : 'y';
  const other = across ? 'y' : 'x';
  const sorted = [...members].sort(
    (a, b) => a[along] - b[along] || a[other] - b[other] || a.index - b.index,
  );
  const count = sorted.length;
  const fitAlong = Math.floor((across ? room.x : room.y) / apart) + 1;
  const fitOther = Math.floor((across ? room.y : room.x) / apart) + 1;
  const steps = Math.min(count, fitAlong);
  const lines = Math.ceil(count / steps);
  if (lines > fitOther) return undefined;
  // Along the group's way the dots go step by step; one step holds a row of `lines` dots side by side.
  const perStep = lines;
  const used = Math.ceil(count / perStep);
  const middle = {
    x: members.reduce((sum, m) => sum + m.x, 0) / count,
    y: members.reduce((sum, m) => sum + m.y, 0) / count,
  };
  const origin = (centre: number, extent: number, size: number) =>
    Math.min(Math.max(centre - extent / 2, radius), radius + size - extent);
  const extentAlong = (used - 1) * apart;
  const extentOther = (perStep - 1) * apart;
  const startAlong = origin(middle[along], extentAlong, across ? room.x : room.y);
  const startOther = origin(middle[other], extentOther, across ? room.y : room.x);
  const found = new Map<number, Point>();
  for (let first = 0; first < count; first += perStep) {
    // Dots of one step stand side by side in the order of their other coordinate.
    const step = sorted
      .slice(first, first + perStep)
      .sort((a, b) => a[other] - b[other] || a[along] - b[along] || a.index - b.index);
    const stepAt = startAlong + (first / perStep) * apart;
    step.forEach((member, side) => {
      const sideAt = startOther + side * apart;
      found.set(member.index, across ? { x: stepAt, y: sideAt } : { x: sideAt, y: stepAt });
    });
  }
  return found;
}

const spread = (members: readonly Member[], axis: 'x' | 'y') =>
  Math.max(...members.map((m) => m[axis])) - Math.min(...members.map((m) => m[axis]));
