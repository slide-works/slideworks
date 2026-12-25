using SlideWorks.WebApi.Features.Checks;

namespace SlideWorks.WebApi.Features.Render.Server;

// The deck and slides a preview_deck call asks for, whichever side draws them. Language is the translation asked for (null
// for the primary) and LanguageName its English name. MeasuredLanguage is what measured findings are stamped with.
public sealed record DeckToPreview(
    string DeckId,
    IReadOnlyList<int> Numbers,
    string? Language,
    string? LanguageName,
    string? MeasuredLanguage,
    string PlayerUrl,
    string ShareCardUrl,
    IReadOnlyList<SlideFinding> StoredFindings);
