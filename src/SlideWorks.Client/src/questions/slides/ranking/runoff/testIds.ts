// The run-off's test ids. Pages/RunoffSlideBody.cs mirrors them; add one there and here together. A column takes its
// count's 1-based number, an item also the text's 0-based written position.
export const RUNOFF_SLIDE_TEST_IDS = {
  columns: 'runoff-slide',
  // "First choices", "Count 2" or "Last count"
  heading: 'runoff-slide-heading',
  name: 'runoff-slide-name',
  // " · out", " · leads" or " · wins"
  mark: 'runoff-slide-mark',
  votes: 'runoff-slide-votes',
  bar: 'runoff-slide-bar',
  // "Counts 2 to 4 aren’t shown."
  skipped: 'runoff-slide-skipped',
} as const;

export const runoffColumnTestId = (count: number) => `runoff-slide-column-${count}`;
export const runoffItemTestId = (count: number, position: number) =>
  `runoff-slide-item-${count}-${position}`;
