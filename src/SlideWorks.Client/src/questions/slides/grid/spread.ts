// Moves overlapping discs apart on the grid slide (SW-10, C7), so every number stays readable.

export type Spot = { x: number; y: number };
export type Bounds = { minX: number; maxX: number; minY: number; maxY: number };

// Spots closer than this count as one spot: the line between them gives no direction to push along.
const SAME = 2;
// The gap asked for grows to its full size over this many rounds, so a crowd opens out evenly and keeps its shape.
const GROWING = 64;
// Each push goes a little past the gap, so discs held against an edge get there in a few rounds.
const PAST = 0.5;
const ROUNDS = 2000;
// Discs still overlapping after this many rounds are jammed in one straight line, where every push runs along the line.
// A short nudge each way off it, now and then, lets them buckle out of it.
const JAMMED = 200;
// For this many rounds a disc that had to move is also kept off the other true spots. After that only the gap counts:
// showing the spots is a wish, readable numbers are not.
const CLEARING = 150;

const within = ({ x, y }: Spot, { minX, maxX, minY, maxY }: Bounds): Spot => ({
  x: Math.min(maxX, Math.max(minX, x)),
  y: Math.min(maxY, Math.max(minY, y)),
});

const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y);

// Where each disc goes: every pair at least `gap` apart and every centre inside `bounds`. In each round every
// overlapping pair asks to move apart along the line between them, half each, and all move at once, so no disc goes
// much further than it has to and one that overlaps nothing stays on its spot. Discs that share a spot start in a
// small circle, in the order given. Nothing here is random: the same spots give the same places. The bounds must have
// room for all the discs. With `clear`, a disc among others also tries to stay that far from their true spots, so that
// the spots can be seen.
export function spread(spots: readonly Spot[], gap: number, bounds: Bounds, clear = 0): Spot[] {
  const turn = (index: number) => (2 * Math.PI * index) / spots.length - Math.PI / 2;
  const inside = {
    minX: bounds.minX + 1,
    maxX: bounds.maxX - 1,
    minY: bounds.minY + 1,
    maxY: bounds.maxY - 1,
  };
  const crowded = spots.map((spot, index) =>
    spots.some((other, i) => i !== index && apart(spot, other) < gap),
  );
  let places = spots.map((spot, index) => {
    if (!spots.some((other, i) => i !== index && apart(spot, other) < SAME)) return { ...spot };
    const centre = within(spot, inside);
    return { x: centre.x + Math.cos(turn(index)), y: centre.y + Math.sin(turn(index)) };
  });
  for (let round = 1; round <= ROUNDS; round++) {
    const asked = gap * Math.min(1, round / GROWING);
    const pushes = places.map(() => ({ x: 0, y: 0 }));
    let overlapped = false;
    for (let i = 0; i < places.length; i++) {
      for (let j = i + 1; j < places.length; j++) {
        const distance = apart(places[i], places[j]);
        if (distance >= asked) continue;
        overlapped = true;
        const [ux, uy] =
          distance > 0
            ? [(places[j].x - places[i].x) / distance, (places[j].y - places[i].y) / distance]
            : [Math.cos(turn(j)), Math.sin(turn(j))];
        const half = (asked + PAST - distance) / 2;
        pushes[i] = { x: pushes[i].x - ux * half, y: pushes[i].y - uy * half };
        pushes[j] = { x: pushes[j].x + ux * half, y: pushes[j].y + uy * half };
      }
    }
    if (clear > 0 && round <= CLEARING) {
      places.forEach((place, i) => {
        if (!crowded[i]) return;
        // The other idea's spot this disc covers most.
        let spot: Spot | undefined;
        let distance = clear * Math.min(1, round / GROWING);
        const wanted = distance;
        spots.forEach((other, j) => {
          if (j === i || !crowded[j] || apart(place, other) >= distance) return;
          distance = apart(place, other);
          spot = other;
        });
        if (spot === undefined) return;
        overlapped = true;
        const [ux, uy] =
          distance > 0
            ? [(place.x - spot.x) / distance, (place.y - spot.y) / distance]
            : [Math.cos(turn(i)), Math.sin(turn(i))];
        const push = wanted + PAST - distance;
        pushes[i] = { x: pushes[i].x + ux * push, y: pushes[i].y + uy * push };
      });
    }
    if (!overlapped && round >= GROWING) break;
    const nudge = round > JAMMED && round % JAMMED < 8 ? 3 : 0;
    places = places.map((place, i) => {
      const { x, y } = pushes[i];
      if (x === 0 && y === 0) return place;
      const moved = { x: x + nudge * Math.cos(turn(i)), y: y + nudge * Math.sin(turn(i)) };
      return within({ x: place.x + moved.x, y: place.y + moved.y }, bounds);
    });
  }
  return places;
}
