using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.TranslationEngine.Admin;

// POST /api/admin/translations/pairs: a new override for the pair A ↔ B, in either order. The fields must be sent but
// may be empty: the service words each refusal (K9).
public sealed record AddPairRequest(
    [property: JsonRequired] string? A,
    [property: JsonRequired] string? B,
    [property: JsonRequired] string? ModelId);
