using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.Templates.Mcp;

// One custom layout of a template's draft. ReviewUrl is the page where its owner approves it.
public sealed record TemplateLayoutInfo(
    string Name,
    string Asset,
    bool Approved,
    [property: JsonPropertyName("review_url")] string ReviewUrl);
