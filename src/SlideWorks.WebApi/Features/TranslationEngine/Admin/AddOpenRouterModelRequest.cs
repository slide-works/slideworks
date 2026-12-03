using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.TranslationEngine.Admin;

// POST /api/admin/translations/models: an OpenRouter model to add (SW-1261 C4). Every member must be sent but may be
// null or empty: the rules word each refusal. TimeoutMs is in milliseconds.
public sealed record AddOpenRouterModelRequest(
    [property: JsonRequired] string? RemoteModel,
    [property: JsonRequired] string? DisplayName,
    [property: JsonRequired] IReadOnlyList<string>? Languages,
    [property: JsonRequired] int? TimeoutMs,
    [property: JsonRequired] int? Parallel,
    [property: JsonRequired] bool DenyDataCollection,
    [property: JsonRequired] bool ReasoningOff);
