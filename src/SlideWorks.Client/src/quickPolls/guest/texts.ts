// The words only a quick poll's card has. Each takes the reader's `t` and calls it with a literal, so the extractor
// finds it. The rest (Send answer, Answer sent, the counts, the failures) are the poll's and the question's words.
import type { TFunction } from '@slideworks/core/i18n';
import type { QuickPreset } from '../types';

export function quickKind(t: TFunction, preset: QuickPreset) {
  if (preset === 'rating') return t('Quick poll · Rate it');
  if (preset === 'number') return t('Quick poll · Your number');
  if (preset === 'cloud') return t('Quick poll · One word or a few');
  if (preset === 'text') return t('Quick poll · In your own words');
  return t('Quick poll · Pick one');
}

// The presenter's question, or the line that stands in for a blank one (D3).
export const quickQuestion = (t: TFunction, question: string) =>
  question || t('Answer the presenter’s question');

export const quickLow = (t: TFunction) => t('Low');
export const quickHigh = (t: TFunction) => t('High');
export const quickNumberLabel = (t: TFunction) => t('Your number');
export const quickNumberRange = (t: TFunction, lowest: number, highest: number) =>
  t('From {lowest, number, integer} to {highest, number, integer}', { lowest, highest });
export const quickMiddle = (t: TFunction, middle: number) =>
  t('Middle answer: {middle, number, integer}', { middle });
export const quickNoName = (t: TFunction) => t('No name is attached');
export const quickOpen = (t: TFunction) => t('Open', { context: 'state' });
export const quickClosed = (t: TFunction) => t('Closed', { context: 'state' });
// A star's name, such as "4 of 5".
export const quickStar = (t: TFunction, value: number, max: number) =>
  t('{value} of {max}', { value, max, context: 'star' });
export const quickFinal = (t: TFunction, count: number) =>
  t('Final: {count, plural, one {# answer} other {# answers}}', { count });
export const quickOffline = (t: TFunction) =>
  t('You’re offline. Your answer is sent when you’re back.');
export const quickChangeHint = (t: TFunction) => t('Tap another answer to change it');
