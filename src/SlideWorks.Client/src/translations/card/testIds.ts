// The deck page's Translations card (SW-886 K7). The acceptance page object mirrors them:
// src/SlideWorks.AcceptanceTests/Pages/TranslationsCard.cs; add an id there and here together. A comment gives the UI
// text, where there is one.
export const TRANSLATIONS_CARD_TEST_IDS = {
  // The card, titled "Translations"
  card: 'translations-card',
  // The switch, named "Translations"
  switch: 'translations-switch',
  // While off: "Off. Guests see the slides in {primary} only." and the hint to turn it on
  offNote: 'translations-off-note',
  // "Primary language" and its select
  primary: 'translations-primary',
  // One row per language
  row: 'translations-row',
  // "{current} of {lines}"
  rowCount: 'translations-row-count',
  // A row's pills: "complete", "{n} missing · slide 5", "{n} out of date · slides 3, 5"
  rowStatus: 'translations-row-status',
  // "Remove {englishName}"
  rowRemove: 'translations-row-remove',
  // "Add a language"
  add: 'translations-add',
  // The "Preview in" menu button
  preview: 'translations-preview',
  // One language in the Preview in menu, showing its own name
  previewItem: 'translations-preview-item',
  // "Couldn't load translations. Try again." or "Couldn't save. Try again." or the server's 400 message
  error: 'translations-error',
  // "Retry"
  retry: 'translations-retry',
} as const;
