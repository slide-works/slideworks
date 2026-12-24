// The chart's shared geometry, in canvas px, for ChartPlot and the regions it
// draws (ChartBars, ChartLines, ChartMarker).

// Series colours in order: the accent, the warning orange and the ink.
export const SERIES_COLORS = ['var(--sw-accent)', 'var(--sw-warn)', 'var(--sw-ink)'] as const;

// The plot's height; its width is the space the layout gives it.
export const PLOT_HEIGHT = 600;

// The top grid line's y, and the gap kept clear right of the plot.
export const TOP = 70;
export const RIGHT = 24;

export const FONT = 22;
export const VALUE_FONT = 24;
export const MARKER_FONT = 20;

// Average glyph widths (in em) used to decide where labels go. They err wide,
// so a label that is placed as fitting does fit. UNIT_EM covers the y unit at
// its widest: eight capital Ws measure 1.0 em each in Inter.
export const DIGIT_EM = 0.62;
export const LABEL_EM = 0.85;
export const UNIT_EM = 1.05;

export type Scale = (value: number) => number;

// The look of a series that is not the highlighted one, as on the sheet: a light tint of the accent, then a light
// grey. Pale on purpose (1.5:1 or more against the slide, see quietColours.test); the names and numbers beside them
// stay in full-contrast text, so nothing depends on seeing the pale shade.
export const QUIET_COLORS = [
  'color-mix(in srgb, var(--sw-accent) 35%, var(--sw-paper))',
  'color-mix(in srgb, var(--sw-muted) 40%, var(--sw-paper))',
] as const;

// The comparison line's grey.
export const COMPARE_COLOR = 'var(--sw-muted)';

// A bar group's width in its slot, and a stacked column's.
export const BAR_GROUP = 0.7;
export const STACK_COLUMN = 0.62;

// The fill of series `index` in a chart that highlights series `highlight` (both 0-based): the accent for the
// highlighted one, then the quiet colours in order.
export function quietFill(index: number, highlight: number): string {
  if (index === highlight) return 'var(--sw-accent)';
  return QUIET_COLORS[index < highlight ? index : index - 1]!;
}

// The order series are stacked in, from the baseline up: the highlighted one first, then the others in their own
// order. Indexes are 0-based.
export function stackOrder(count: number, highlight: number | undefined): number[] {
  const all = Array.from({ length: count }, (_, j) => j);
  return highlight === undefined ? all : [highlight, ...all.filter((j) => j !== highlight)];
}

// The slide-coloured band under the comparison line, in px. On columns it is narrow, so it does not cut a tall column
// visibly in two, yet wider than the 3 px dots so each dot sits on the slide's colour; on lines it is only over
// the grid.
export const BAND_ON_COLUMNS = 8;
export const BAND_ON_LINES = 14;
