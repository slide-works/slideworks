using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.Pages.Mcp;

// The page get_page reads, with its text and files. Source is "yours", "shared" or "public"; Owner is null on the caller's own.
public sealed record PageDetail(
    string Id,
    string ShortName,
    string Name,
    string Purpose,
    Visibility Visibility,
    string Source,
    string? Owner,
    long Revision,
    string Text,
    string Url,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<PageFileEntry>? Files);
