import { TRANSLATIONS_CARD_TEST_IDS } from './testIds';

// The deck page's Translations card (SW-886 K7), for a person who can edit the deck. It reads
// GET /api/decks/{deckId}/translations on mount and again whenever `revision` changes.
// TODO: the real card (switch, primary language, rows with coverage, add and remove, Preview in) replaces this hidden
// stand-in, which makes no request.
export function TranslationsCard({ deckId, revision }: { deckId: string; revision: number }) {
  return (
    <section
      data-testid={TRANSLATIONS_CARD_TEST_IDS.card}
      data-deck-id={deckId}
      data-revision={revision}
      hidden
    />
  );
}
