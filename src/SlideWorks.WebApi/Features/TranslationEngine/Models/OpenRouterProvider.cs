using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.TranslationEngine.Models;

public sealed record OpenRouterProvider([property: JsonPropertyName("data_collection")] string DataCollection);
