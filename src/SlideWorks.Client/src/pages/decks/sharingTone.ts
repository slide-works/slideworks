import type { SharingLevel } from '../../api/types';

// The colours of a deck's sharing pill, in the library and on the deck page.
export const SHARING_TONE: Record<SharingLevel, string> = {
  private: 'bg-panel-2 text-ink-muted',
  link: 'bg-accent-soft text-accent-dark',
  named: 'bg-ok-soft text-ok',
};
