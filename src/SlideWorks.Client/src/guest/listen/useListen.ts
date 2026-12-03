import { createContext, useContext } from 'react';
import type { ListenControl } from './types';

// Listening switched off: what a page with no listen provider (the owner's screens, a bare mount) reads.
export const LISTEN_OFF: ListenControl = {
  shown: false,
  status: 'off',
  readingSeq: null,
  nextSeq: null,
  skipped: 0,
  skippedAt: null,
  sheetOpen: false,
  language: null,
  voices: null,
  open: () => undefined,
  closeSheet: () => undefined,
  preview: () => undefined,
  start: () => undefined,
  stop: () => undefined,
  resume: () => undefined,
  setLandscapeCaptions: () => undefined,
  speakerName: '',
};

export const ListenContext = createContext<ListenControl>(LISTEN_OFF);

export const useListen = (): ListenControl => useContext(ListenContext);
