// The chart layout's slots (K5). Field names are frozen; the server sets the limits.
import type { CalloutBlock, Emphasis } from './blocks';
import type { AssertTrue, ListsEveryKey } from './keyChecks';

export type ChartCompare = { name: string; values: number[] };
export type ChartSeries = { name: string; values: number[] };

export type ChartSlots = {
  kicker?: string;
  headline: string;
  kind: 'line' | 'bar' | 'stacked';
  xLabels: string[];
  series: ChartSeries[];
  // 1-based on series: the one the headline is about. It is drawn in the accent, the others go quiet and
  // names sit on the plot instead of in a legend.
  highlight?: number;
  // A thin dashed line to compare against, such as a target or last year: one value per xLabel. Not with stacked.
  compare?: ChartCompare;
  yUnit?: string;
  caption?: string;
  // x is 1-based on xLabels: 1 is the first label, 3.5 sits between the third and fourth.
  marker?: { x: number; label: string };
  callout?: CalloutBlock;
  emphasis?: Emphasis[];
};

// Every top-level slot key, at runtime. `satisfies` stops a key that isn't in
// the type, and KeysComplete stops a key of the type from being left out.
export const KEYS = [
  'kicker',
  'headline',
  'kind',
  'xLabels',
  'series',
  'highlight',
  'compare',
  'yUnit',
  'caption',
  'marker',
  'callout',
  'emphasis',
] as const satisfies readonly (keyof ChartSlots)[];
export type KeysComplete = AssertTrue<ListsEveryKey<ChartSlots, typeof KEYS>>;
