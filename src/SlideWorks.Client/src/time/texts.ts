// The words of a time limit on a guest's phone and the big screen. Each takes the reader's `t` and calls it with a
// literal, so the extractor finds it. The presenter's words are English only and aren't here.
import type { TFunction } from '@slideworks/core/i18n';

export const secondsLeft = (t: TFunction, n: number) => t('{n} s', { n });
// Announced once by a screen reader on the phone.
export const tenSecondsLeft = (t: TFunction) => t('10 seconds left');
export const lateAnswer = (t: TFunction) =>
  t('Your answer arrived after time ran out, so it doesn’t count.');
export const offlineWithLimit = (t: TFunction) =>
  t('You’re offline. Your answer counts only if it arrives before time runs out.');
export const ringLabel = (t: TFunction, n: number) =>
  t('{n, plural, one {# second left} other {# seconds left}}', { n });
