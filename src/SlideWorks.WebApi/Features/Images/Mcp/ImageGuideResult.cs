using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.Images.Mcp;

// image_guide: the Markdown guide. A wrapper object, because MCP clients refuse structured content that is not an object.
// With a kind, Script, ScriptName and ExpiresInSeconds come too; without one, only Guide.
public sealed record ImageGuideResult(
    string Guide,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Script = null,
    [property: JsonPropertyName("script_name"), JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? ScriptName = null,
    [property: JsonPropertyName("expires_in_seconds"), JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? ExpiresInSeconds = null);
