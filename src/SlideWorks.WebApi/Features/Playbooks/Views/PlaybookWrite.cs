using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.Playbooks.Views;

// POST /api/playbooks: the whole form. Template is a template ref, or null for none.
public sealed record PlaybookWrite(
    [property: JsonRequired] string Name,
    [property: JsonRequired] string ShortName,
    [property: JsonRequired] string Purpose,
    string? Template,
    [property: JsonRequired] string Prompt,
    [property: JsonRequired] IReadOnlyList<PlaybookInput> Inputs);
