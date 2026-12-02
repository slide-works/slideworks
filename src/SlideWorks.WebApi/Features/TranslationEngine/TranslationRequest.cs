namespace SlideWorks.WebApi.Features.TranslationEngine;

// One sentence to translate (SW-943 K2). From and To are catalogue codes. With DetectFrom true, From is only a hint and
// the engine detects the source language (D21); a caller with a fixed source (SW-884's live subtitles) leaves it false.
// The text is never logged or stored (D18).
public sealed record TranslationRequest(
    string Text,
    string From,
    string To,
    TranslationContext Context,
    TranslationSource Source,
    bool DetectFrom = false);
