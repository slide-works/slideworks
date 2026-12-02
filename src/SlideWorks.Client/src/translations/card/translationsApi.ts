import { api } from '../../api/client';
import type { TranslationsChange, TranslationsView } from './translationsView';

// The Translations card's routes (SW-886 K7), for a person who can edit the deck. Both answer the deck's
// TranslationsView. 404 when the caller can't edit the deck; 400 with the server's own message when a change is
// refused, which the card shows as it is.

export function translationsPath(deckId: string): string {
  return `/api/decks/${encodeURIComponent(deckId)}/translations`;
}

// GET /api/decks/{id}/translations
export function readTranslations(deckId: string): Promise<TranslationsView> {
  return api.get<TranslationsView>(translationsPath(deckId));
}

// PUT /api/decks/{id}/translations, with any of enabled, primary and languages.
export function saveTranslations(
  deckId: string,
  change: TranslationsChange,
): Promise<TranslationsView> {
  return api.put<TranslationsView>(translationsPath(deckId), change);
}
