using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.TranslationEngine.Models;

public sealed record OpenRouterReasoning([property: JsonPropertyName("enabled")] bool Enabled);
