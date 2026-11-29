namespace SlideWorks.Core.TranslationEngine;

// The server's translation models (SW-943 K1), from the configuration section Translation: which models exist, where
// they answer and what they translate. DefaultModel only seeds the admin's default the first time. Models are added or
// removed here, by a deploy, never from the admin page. An empty list is valid: nothing is translated.
public sealed record TranslationOptions(string? DefaultModel, IReadOnlyList<TranslationModelOptions> Models)
{
    public const string SECTION = "Translation";
}
