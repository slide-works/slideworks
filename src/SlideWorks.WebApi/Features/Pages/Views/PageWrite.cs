using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.Pages.Views;

// POST /api/pages: the whole form. Visibility is Private when left out; Public starts the page public.
public sealed record PageWrite(
    [property: JsonRequired] string Name,
    [property: JsonRequired] string ShortName,
    [property: JsonRequired] string Purpose,
    [property: JsonRequired] string Text,
    Visibility? Visibility = null);
