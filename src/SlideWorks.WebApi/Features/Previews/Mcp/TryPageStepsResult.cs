using System.Text.Json.Serialization;
using SlideWorks.WebApi.Features.Pages.Mcp;

namespace SlideWorks.WebApi.Features.Previews.Mcp;

// try_page without slides. Page is left out for a page never saved. UploadUrl is what each image file's name is added to.
public sealed record TryPageStepsResult(
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] PageTrySummary? Page,
    IReadOnlyList<string> Steps,
    TryPageTemplate Template,
    [property: JsonPropertyName("upload_url")] string UploadUrl,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<PageFileEntry>? Files);
