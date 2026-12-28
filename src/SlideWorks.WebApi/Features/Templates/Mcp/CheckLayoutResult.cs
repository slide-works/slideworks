using System.Text.Json.Serialization;
using SlideWorks.WebApi.Features.Templates.Layouts;

namespace SlideWorks.WebApi.Features.Templates.Mcp;

// check_layout. Layout is null when the document was refused before its name was read. Uploaded is false for a document
// sent with the call. Passed: the layout was measured and nothing was found, so its owner can approve it. Refused is what
// an upload of the document would be refused with. Measured is false when nothing was drawn, and Error then says why.
public sealed record CheckLayoutResult(
    string Template,
    string? Layout,
    bool Uploaded,
    bool Approved,
    bool Passed,
    bool Measured,
    IReadOnlyList<LayoutFinding> Findings,
    [property: JsonPropertyName("not_checked")] IReadOnlyList<string> NotChecked,
    IReadOnlyList<TemplateRefusalDetail> Refused,
    [property: JsonPropertyName("review_url")] string? ReviewUrl,
    string? Error);
