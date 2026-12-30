// The words of a countdown on a guest's phone and the big screen. Each takes the reader's `t` and calls it with a
// literal, so the extractor finds it. The presenter's words are English only and aren't here.
import type { TFunction } from '@slideworks/core/i18n';

export const timesUp = (t: TFunction) => t('Time’s up');
// Under the big time on a phone.
export const timeLeft = (t: TFunction) => t('left');
// On a phone, and the lower-case one beside a label on a slide.
export const paused = (t: TFunction) => t('Paused', { context: 'countdown' });
export const pausedLower = (t: TFunction) => t('paused', { context: 'countdown' });
export const lastMinutes = (t: TFunction, n: number) =>
  t('{n, plural, one {Last minute} other {Last # minutes}}', { n });
export const lastMinutesLower = (t: TFunction, n: number) =>
  t('{n, plural, one {last minute} other {last # minutes}}', { n });
export const lastSeconds = (t: TFunction, n: number) =>
  t('{n, plural, one {Last second} other {Last # seconds}}', { n });
export const lastSecondsLower = (t: TFunction, n: number) =>
  t('{n, plural, one {last second} other {last # seconds}}', { n });
export const startsWhen = (t: TFunction, name: string) => t('Starts when {name} does', { name });
export const backTo = (t: TFunction, name: string) => t('Back to {name}', { name });
// Read aloud by a screen reader.
export const minutesLeft = (t: TFunction, n: number) =>
  t('{n, plural, one {One minute left} other {# minutes left}}', { n });
export const secondsLeftAloud = (t: TFunction, n: number) =>
  t('{n, plural, one {# second left} other {# seconds left}}', { n });
// The accessible names of the ring on a slide and of the card on a phone. time is the digits left.
export const ringName = (t: TFunction, time: string) => t('Countdown, {time} left', { time });
export const cardName = (t: TFunction) => t('Countdown');

const wholeMinutes = (ms: number) => ms % 60_000 === 0;

// The words for the orange phase: minutes when it warns at whole minutes, else seconds.
export function warnWords(t: TFunction, warnMs: number, lower: boolean): string {
  if (wholeMinutes(warnMs)) return (lower ? lastMinutesLower : lastMinutes)(t, warnMs / 60_000);
  return (lower ? lastSecondsLower : lastSeconds)(t, warnMs / 1000);
}

// The same choice for the line a screen reader says.
export function warnAloud(t: TFunction, warnMs: number): string {
  return wholeMinutes(warnMs)
    ? minutesLeft(t, warnMs / 60_000)
    : secondsLeftAloud(t, warnMs / 1000);
}
