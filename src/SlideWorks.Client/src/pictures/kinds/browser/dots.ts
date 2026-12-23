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

// The same, with the groups of dots that were laid out together, each a list of indexes into the notes.
export function layOutDots(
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
