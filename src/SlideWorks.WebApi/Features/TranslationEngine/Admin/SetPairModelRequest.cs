using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.TranslationEngine.Admin;

// PUT /api/admin/translations/pairs/{a}/{b}: the model for an existing override. The field must be sent but may be
// empty: the service words the refusal (K9).
public sealed record SetPairModelRequest([property: JsonRequired] string? ModelId);
