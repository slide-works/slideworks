using System.Text.Json.Serialization;
using SlideWorks.WebApi.Features.Checks;
using SlideWorks.WebApi.Features.Pages.Mcp;

namespace SlideWorks.WebApi.Features.Previews.Mcp;

// try_page with slides. Url is the preview page, Slides how many were sent, and Pictures the numbers of the attached
// pictures, in order. Page is left out for a page never saved.
public sealed record TryPageDrawResult(
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] PageTrySummary? Page,
    TryPageTemplate Template,
    string Url,
    int Slides,
    IReadOnlyList<int> Pictures,
    IReadOnlyList<TryPageRefusedSlide> Refused,
    [property: JsonPropertyName("not_drawn")] IReadOnlyList<int> NotDrawn,
    IReadOnlyList<SlideFinding> Findings,
    [property: JsonPropertyName("expires_in_seconds")] int ExpiresInSeconds,
    string Next);
