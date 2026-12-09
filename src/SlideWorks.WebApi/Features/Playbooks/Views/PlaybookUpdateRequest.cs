using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.Playbooks.Views;

// PUT /api/playbooks/{id}: the whole form and the revision the editor loaded. A null Template clears the template.
public sealed record PlaybookUpdateRequest(
    [property: JsonRequired] string Name,
    [property: JsonRequired] string ShortName,
    [property: JsonRequired] string Purpose,
    string? Template,
    [property: JsonRequired] string Prompt,
    [property: JsonRequired] IReadOnlyList<PlaybookInput> Inputs,
    [property: JsonRequired] long Revision)
{
    // Every field set, and a null Template as "" (clear), as IPlaybooks.UpdateAsync reads it.
    public PlaybookPatch ToPatch() => new(Name, ShortName, Purpose, Prompt, Inputs, Template ?? "");
}
