namespace SlideWorks.WebApi.Features.TranslationEngine.Admin;

// GET /api/admin/translations, and the answer to every write (src/contracts/screens/admin-translations.json). The server
// works out every route, flag and label, so the client never decides which model translates a pair. DefaultMissing is
// the catalogue codes the default model doesn't list: every code when there is no default. Routes holds one cell per
// unordered pair of catalogue languages.
public sealed record AdminTranslationsView(
    IReadOnlyList<AdminModelCard> Models,
    string? DefaultModelId,
    IReadOnlyList<string> DefaultMissing,
    IReadOnlyList<AdminLanguage> Languages,
    IReadOnlyList<AdminPairRow> Pairs,
    IReadOnlyList<AdminRouteCell> Routes);
