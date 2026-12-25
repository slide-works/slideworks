// The grid slide's plot (SW-10, C7), in slide pixels. It has one size whatever the body's height, so the deck page,
// a thumbnail, a preview and print all draw the same picture without measuring anything.
import { spread, type Spot } from './spread';

export const PLOT = { width: 1000, height: 420 } as const;
export const DISC_RADIUS = 26;
// Between two centres: two discs and room between them to see the lines and the true spot.
export const DISC_GAP = 2 * DISC_RADIUS + 12;
// How far inside the frame the ends of both axes are, so a disc at an end, with its ring, is whole inside the grid.
export const INSET = DISC_RADIUS + 6;

const BOUNDS = {
  minX: INSET,
  maxX: PLOT.width - INSET,
  minY: INSET,
  maxY: PLOT.height - INSET,
};

// A place on the plot for values of 0 to 1000, x from the left and y from the bottom (C2).
export const spotOf = (x: number, y: number): Spot => ({
  x: BOUNDS.minX + (x / 1000) * (BOUNDS.maxX - BOUNDS.minX),
  y: BOUNDS.maxY - (y / 1000) * (BOUNDS.maxY - BOUNDS.minY),
});

export type Disc = { item: number; spot: Spot; place: Spot };

// A disc for each idea with an average: its true spot and where the disc is drawn. An idea nobody placed has none.
export function discsOf(rows: readonly ({ x: number; y: number } | null)[]): Disc[] {
  const placed = rows.flatMap((row, item) =>
    row === null ? [] : [{ item, spot: spotOf(row.x, row.y) }],
  );
  const places = spread(
    placed.map(({ spot }) => spot),
    DISC_GAP,
    BOUNDS,
  );
  return placed.map((disc, index) => ({ ...disc, place: places[index] }));
}

// A faint dot's radius: its area grows with how many answers it stands for, up to a limit.
export const dotRadius = (count: number) => Math.min(16, 5 * Math.sqrt(count));
