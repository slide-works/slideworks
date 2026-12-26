import type { ReactNode } from 'react';
import type { Checker } from '../check';
import type { DrawProps, PictureKindName } from '../types';

// Each kind loads on demand, so a page pays only for the one it draws. Never edited after the first wave: a kind's
// task fills in its own file.
// A loaded kind as the page holds it: what check returns is what Draw takes, which only the kind itself knows.
export type LoadedKind = {
  name: string;
  check(data: unknown, c: Checker): unknown;
  Draw(props: DrawProps<never>): ReactNode;
};
type Loader = () => Promise<{ kind: LoadedKind }>;

export const KINDS: Record<PictureKindName, Loader> = {
  line: () => import('./line'),
  'before-after': () => import('./before-after'),
  stacked: () => import('./stacked'),
  slope: () => import('./slope'),
  heatmap: () => import('./heatmap'),
  waterfall: () => import('./waterfall'),
  'small-multiples': () => import('./small-multiples'),
  architecture: () => import('./architecture'),
  sequence: () => import('./sequence'),
  browser: () => import('./browser'),
  phones: () => import('./phones'),
  trace: () => import('./trace'),
  api: () => import('./api'),
  code: () => import('./code'),
  scatter: () => import('./scatter'),
  'box-plot': () => import('./box-plot'),
  'confidence-interval': () => import('./confidence-interval'),
};
