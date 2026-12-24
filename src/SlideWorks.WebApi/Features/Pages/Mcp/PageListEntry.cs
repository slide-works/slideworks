using SlideWorks.WebApi.Features.Pages.Views;

using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.Pages.Mcp;

// One page in list_pages, without its text. Files counts its files and is left out for none. Source is "yours", "shared" or "public"; Owner is null on the caller's own.
public sealed record PageListEntry(
    string Id,
    string ShortName,
    string Name,
    string Purpose,
    Visibility Visibility,
    string Source,
    string? Owner,
    int Length,
    PageUsedInCounts UsedIn,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] int Files);
