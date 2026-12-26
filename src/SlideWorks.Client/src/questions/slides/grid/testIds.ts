// The test ids of the grid slide's body (SW-10, C7). Pages/GridSlideBody.cs mirrors them; add one there and here
// together. Per-idea ids take the idea's 0-based written position.
export const GRID_SLIDE_TEST_IDS = {
  // The grid itself, without the labels around it.
  plot: 'grid-slide-plot',
  // A faint dot: the answers that fell on one spot, for one idea.
  dot: 'grid-slide-dot',
} as const;

export const gridIdeaTestId = (position: number) => `grid-slide-idea-${position}`;
// The faint dots of one idea.
export const gridDotsTestId = (position: number) => `grid-slide-dots-${position}`;
// The idea's numbered average, and the line back to its true spot when the disc had to move.
export const gridDiscTestId = (position: number) => `grid-slide-disc-${position}`;
export const gridLineTestId = (position: number) => `grid-slide-line-${position}`;
