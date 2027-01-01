import type { QuickOpenPreset, QuickPreset } from './types';

// A word cloud or short text, which runs an open response's rounds rather than a poll's (SW-619 C11). Apart from the
// presenter's hook, so a phone can ask without carrying it.
export const isOpenPreset = (preset: QuickPreset): preset is QuickOpenPreset =>
  preset === 'cloud' || preset === 'text';
