using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.Pages.Views;

// POST /api/pages: the whole form. The page starts Private. Files is the ids of uploaded files.
public sealed record PageWrite(
    [property: JsonRequired] string Name,
    [property: JsonRequired] string ShortName,
    [property: JsonRequired] string Purpose,
    [property: JsonRequired] string Text,
    IReadOnlyList<string>? Files = null);
