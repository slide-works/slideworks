// The test ids of the scales slide's body (SW-10, C7). Pages/ScalesSlideBody.cs mirrors them; add one there and here
// together. All but `ends` are in each row's track: find them inside that row.
export const SCALES_SLIDE_TEST_IDS = {
  // The drawing: the axis, a dot per step, and once somebody answered the curve and the average.
  drawing: 'scales-slide-drawing',
  curve: 'scales-slide-curve',
  average: 'scales-slide-average',
  // The names and numbers of the two ends, under the tracks.
  ends: 'scales-slide-ends',
} as const;
