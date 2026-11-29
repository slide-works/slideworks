using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.TranslationEngine.Admin;

// PUT /api/admin/translations/default. The field must be sent but may be empty: the service words the refusal (K9), so
// it is nullable here rather than refused by model validation, as ProfileUpdate does.
public sealed record SetDefaultModelRequest([property: JsonRequired] string? ModelId);
