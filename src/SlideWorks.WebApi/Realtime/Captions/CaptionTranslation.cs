using SlideWorks.Core.TranslationEngine;

namespace SlideWorks.WebApi.Realtime.Captions;

// What translating one final into one language came to: the text to send (the heard text when it failed), whether it is a
// translation, and what the engine reported, for the delivery row (L8). Source is the text it was translated from, set only
// for a translation made while the admin's caption debug switch is on.
internal sealed record CaptionTranslation(string Text, bool Translated, TranslationOutcome Outcome, string? ModelId, int TranslateMs)
{
    public string? Source { get; init; }
}
