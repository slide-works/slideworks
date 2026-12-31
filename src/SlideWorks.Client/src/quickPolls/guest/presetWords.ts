import type { TFunction } from '@slideworks/core/i18n';
import type { QuickPreset } from '../types';

// The words a preset writes itself. A to D are letters and Number has none, so they show as sent.
const WORDS: Partial<Record<QuickPreset, (t: TFunction) => string[]>> = {
  yesNo: (t) => [t('Yes'), t('No')],
  yesNoNotSure: (t) => [t('Yes'), t('No'), t('Not sure')],
  agree: (t) => [
    t('Strongly agree'),
    t('Agree'),
    t('Neutral'),
    t('Disagree'),
    t('Strongly disagree'),
  ],
  rating: (t) => [t('Rating')],
};

// The texts a phone shows for a quick poll's options, by position (C4). A preset's own words are in the reader's
// language; typed texts, and those of a preset this page has no words for, are as sent.
export function presetWords(
  t: TFunction,
  preset: QuickPreset,
  typed: boolean,
  options: readonly string[],
): readonly string[] {
  const words = typed ? undefined : WORDS[preset];
  return words ? words(t) : options;
}
