import translationsJson from '@contracts/screens/translations.json' with { type: 'json' };
import type { TranslationsView } from '../../translations/card/translationsView';
import type { Widen } from './widen';

// SW-886's Translations card (K7): the shared sample both sides build against. On, primary en, and three languages in
// this order: th complete, ja with one line missing on slide 5, es with one line out of date on slide 3.
export const translationsSample =
  translationsJson satisfies Widen<TranslationsView> as TranslationsView;
