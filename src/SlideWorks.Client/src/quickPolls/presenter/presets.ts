import type { QuickPreset } from '../types';

// The presets as the presenter window names them, in the order of their keys, 1 to 8.
export const PRESETS: readonly { preset: QuickPreset; name: string; hint?: string }[] = [
  { preset: 'yesNo', name: 'Yes / No' },
  { preset: 'yesNoNotSure', name: 'Yes / No / Not sure' },
  { preset: 'agree', name: 'Agree to disagree', hint: '5 steps' },
  { preset: 'rating', name: 'Rating', hint: '1 to 5 stars' },
  { preset: 'abcd', name: 'A / B / C / D' },
  // Its hint is the range typed below.
  { preset: 'number', name: 'Number' },
  { preset: 'cloud', name: 'Word cloud' },
  { preset: 'text', name: 'Short text' },
];

export const presetName = (preset: QuickPreset) =>
  PRESETS.find((other) => other.preset === preset)!.name;
