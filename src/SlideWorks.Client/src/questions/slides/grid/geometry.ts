// The grid slide's plot (SW-10, C7), in slide pixels. It has a size for a body under a two-line question and a taller
// one for under a one-line question, and is narrower when the list needs the width. A thumbnail, a preview and print
// take the same sizes as the live slide.
import { spread, type Spot } from './spread';

export type Plot = { width: number; height: number; radius: number; crowdedRadius: number };

export const plotOf = (width: number, tall: boolean): Plot =>
  tall
    ? { width, height: 480, radius: 30, crowdedRadius: 24 }
    : { width, height: 420, radius: 26, crowdedRadius: 21 };

export const PLOT = plotOf(1000, false);

// How far inside the frame the ends of both axes are, so a disc at an end, with its ring, is whole inside the grid. It
// is the same when the discs are drawn smaller, so the dots don't move.
export const insetOf = (plot: Plot) => plot.radius + 6;

// Between two centres: two discs and room between them to see the lines and the true spot.
export const gapOf = (radius: number) => 2 * radius + 16;

const boundsOf = (plot: Plot) => {
  const inset = insetOf(plot);
  return { minX: inset, maxX: plot.width - inset, minY: inset, maxY: plot.height - inset };
};

// A place on the plot for values of 0 to 1000, x from the left and y from the bottom (C2).
export function spotOf(x: number, y: number, plot: Plot): Spot {
  const { minX, maxX, minY, maxY } = boundsOf(plot);
  return { x: minX + (x / 1000) * (maxX - minX), y: maxY - (y / 1000) * (maxY - minY) };
}

export type Disc = { item: number; spot: Spot; place: Spot };

// A disc for each idea with an average: its true spot, where the disc is drawn and how large. An idea nobody placed has
// none. Where discs would cover one another, all are drawn smaller and placed to leave the true spots in view.
export function discsOf(rows: readonly ({ x: number; y: number } | null)[], plot: Plot) {
  const placed = rows.flatMap((row, item) =>
    row === null ? [] : [{ item, spot: spotOf(row.x, row.y, plot) }],
  );
  const spots = placed.map(({ spot }) => spot);
  const crowded = spots.some((a, i) =>
    spots.some((b, j) => j > i && Math.hypot(a.x - b.x, a.y - b.y) < gapOf(plot.radius)),
  );
  const radius = crowded ? plot.crowdedRadius : plot.radius;
  const places = spread(spots, gapOf(radius), boundsOf(plot), radius + 6);
  const discs: Disc[] = placed.map((disc, index) => ({ ...disc, place: places[index] }));
  return { radius, discs };
}

// A faint dot's radius: its area grows with how many answers it stands for, up to a limit.
export const dotRadius = (count: number) => Math.min(16, 5 * Math.sqrt(count));
