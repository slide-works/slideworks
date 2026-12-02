using SlideWorks.WebApi.Features.Look.Views;
using SlideWorks.WebApi.Features.Translations;

namespace SlideWorks.WebApi.Features.Live;

// The language the big screen shows the speaker's words in. Languages are the ones it can be set to: the deck's primary
// and its translation list, while translations are on (none while they are off). Language is one of them, or null for the
// words as heard; a stored language that is no longer one of them reads as null.
public sealed record ScreenCaptionsView(string? Language, IReadOnlyList<string> Languages)
{
    public static ScreenCaptionsView From(ChromeOverridesView overrides, TranslationSettings settings)
    {
        IReadOnlyList<string> languages = settings.Enabled
            ? [.. new[] { settings.Primary }.Concat(settings.Languages).Distinct(StringComparer.Ordinal)]
            : [];
        var language = overrides.CaptionsLanguage is { } code && languages.Contains(code, StringComparer.Ordinal) ? code : null;
        return new ScreenCaptionsView(language, languages);
    }
}
