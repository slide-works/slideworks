import type { ModelStore } from './types';

const NONE: never[] = [];

// TODO: the real store (manifest from GET /api/speech/models, downloads, checksums, paths on disk).
export const stubModelStore: ModelStore = {
  refresh: () => Promise.resolve(),
  statuses: () => NONE,
  subscribe: () => () => undefined,
  download: () => Promise.resolve(),
  cancel: () => Promise.resolve(),
  pathsFor: () => null,
  manifest: () => NONE,
};
