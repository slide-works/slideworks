namespace SlideWorks.WebApi.Features.Translations.Views;

// One language on the Translations card (SW-886 K7): its code and both names from LanguageCatalogue, its coverage in
// lines, the 1-based slides (ascending) with a missing or an out-of-date line, and the player's address in that language.
public sealed record TranslationLanguageView(
    string Code,
    string Name,
    string EnglishName,
    int Lines,
    int Current,
    int Stale,
    int Missing,
    IReadOnlyList<int> MissingSlides,
    IReadOnlyList<int> StaleSlides,
    string PreviewUrl);
