namespace SlideWorks.WebApi.Features.Translations.Views;

// GET and PUT /api/decks/{id}/translations: the deck page's Translations card (src/contracts/screens/translations.json,
// SW-886 K7). Languages is the deck's stored list in its stored order, kept while translations are off; the primary is
// never in it. Nothing is nullable.
public sealed record TranslationsView(bool Enabled, string Primary, IReadOnlyList<TranslationLanguageView> Languages);
