import type { ReactNode } from 'react';
import type { Checker } from './check';

// The four places a picture goes on a slide (contracts/picture-sizes.json).
export type PictureSlot = 'image' | 'image-points' | 'image-right' | 'column';
export type PictureTone = 'light' | 'dark';

// The file an agent writes (C5).
export type PictureFile = {
  kind: string;
  slot: PictureSlot;
  surface?: PictureTone;
  data: unknown;
};

export type DrawProps<Data> = {
  data: Data;
  // The picture's own size in slide pixels.
  width: number;
  height: number;
  tone: PictureTone;
  // The object URL of an image the data names, by its file name.
  imageSrc(name: string): string;
};

// One kind of picture (C5): its data rules and its drawing.
export type PictureKind<Data> = {
  name: string;
  // Reports every problem through the checker; returns the data when it is valid.
  check(data: unknown, c: Checker): Data | undefined;
  // A function component: it may use hooks.
  Draw(props: DrawProps<Data>): ReactNode;
};

// The 17 names, frozen. The server keeps the same list in the same order.
export const PICTURE_KIND_NAMES = [
  'line',
  'before-after',
  'stacked',
  'slope',
  'heatmap',
  'waterfall',
  'small-multiples',
  'architecture',
  'sequence',
  'browser',
  'phones',
  'trace',
  'api',
  'code',
  'scatter',
  'box-plot',
  'confidence-interval',
] as const;
export type PictureKindName = (typeof PICTURE_KIND_NAMES)[number];
