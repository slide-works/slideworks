using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.TranslationEngine.Admin;

// POST /api/admin/translations/try. With no ModelId the text goes the way a live sentence would; with one, straight to
// that model. Text, From and To must be sent but may be empty: the service words each refusal (K9), such as "Type some
// text to translate." for empty or whitespace text.
public sealed record TryTranslationRequest(
    [property: JsonRequired] string? Text,
    [property: JsonRequired] string? From,
    [property: JsonRequired] string? To,
    string? ModelId);
