// The deck page's Translations card over HTTP (SW-886 K7, src/contracts/screens/translations.json), mirroring the
// server's TranslationsView and TranslationLanguageView. Nothing is nullable. Slide numbers are 1-based and ascending;
// counts are lines. `languages` is the deck's list in its stored order, kept while translations are off, and never
// holds the primary.

export type TranslationLanguageView = {
  code: string;
  // The language's own name, such as "ไทย"
  name: string;
  // Its English name, such as "Thai"
  englishName: string;
  lines: number;
  current: number;
  stale: number;
  missing: number;
  missingSlides: number[];
  staleSlides: number[];
  // The player in this language: /d/{id}/{slug}?language={code}
  previewUrl: string;
};

export type TranslationsView = {
  enabled: boolean;
  primary: string;
  languages: TranslationLanguageView[];
};

// The PUT body: only what is given changes (the server's SetTranslationsChange).
export type TranslationsChange = {
  enabled?: boolean;
  primary?: string;
  languages?: string[];
};
