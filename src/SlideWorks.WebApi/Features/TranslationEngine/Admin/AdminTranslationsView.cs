namespace SlideWorks.WebApi.Features.TranslationEngine.Admin;

// GET /api/admin/translations, and the answer to every write (src/contracts/screens/admin-translations.json). The server
// works out every route, flag and label, so the client never decides which model translates a pair. DefaultMissing is
// the catalogue codes the default model doesn't list: every code when there is no default. Routes holds one cell per
// unordered pair of catalogue languages. OpenRouterKeySet says whether the server has an OpenRouter key; OpenRouterModels
// holds one entry per live OpenRouter model, in Models order; RemovedModels names each removed OpenRouter model a live pair
// row still names (SW-1261 C5). CaptionDebug is the caption debug switch: while on, translated captions also carry the
// text they were translated from, and the big screen and the guest strip show the two side by side.
public sealed record AdminTranslationsView(
    IReadOnlyList<AdminModelCard> Models,
    string? DefaultModelId,
    IReadOnlyList<string> DefaultMissing,
    IReadOnlyList<AdminLanguage> Languages,
    IReadOnlyList<AdminPairRow> Pairs,
    IReadOnlyList<AdminRouteCell> Routes,
    bool OpenRouterKeySet,
    IReadOnlyList<AdminOpenRouterModel> OpenRouterModels,
    IReadOnlyList<AdminRemovedModel> RemovedModels,
    bool CaptionDebug);
