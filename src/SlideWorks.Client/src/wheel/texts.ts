// The words of a wheel on a guest's phone and the big screen. Each takes the reader's `t` and calls it with a literal,
// so the extractor finds it. The presenter's words are English only and aren't here.
import type { TFunction } from '@slideworks/core/i18n';

export const onTheWheel = (t: TFunction, n: number) =>
  t('{n, plural, one {# on the wheel} other {# on the wheel}}', { n });
// On a slide while the wheel turns, and the phone's card, which has the ellipsis.
export const spinning = (t: TFunction) => t('Spinning');
export const spinningCard = (t: TFunction) => t('Spinning…');
// Above the result: a person's name or a topic.
export const picked = (t: TFunction) => t('Picked');
// The heading of the earlier picks on a slide, and the phone's one line of them. names is already joined.
export const before = (t: TFunction) => t('Before');
export const beforeNames = (t: TFunction, names: string) => t('Before: {names}', { names });
export const firstPick = (t: TFunction) => t('The first pick');
export const notSpunYet = (t: TFunction) => t('Not spun yet');
export const spinsTheWheel = (t: TFunction, name: string) => t('{name} spins the wheel', { name });
// Read aloud by a screen reader.
export const pickedAloud = (t: TFunction, name: string) => t('Picked: {name}', { name });
// The accessible names of the wheel on a slide.
export const wheelWithEntries = (t: TFunction, n: number) =>
  t('{n, plural, one {Wheel with # entry} other {Wheel with # entries}}', { n });
export const wheelSpinning = (t: TFunction) => t('Wheel, spinning');
export const wheelStoppedOn = (t: TFunction, name: string) =>
  t('Wheel, stopped on {name}', { name });
// The accessible name of the card on a phone.
export const cardName = (t: TFunction) => t('Wheel');
