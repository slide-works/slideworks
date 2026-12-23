using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.Pages.Views;

// PUT /api/pages/{id}: the whole form and the revision the editor loaded. Files left out keeps the files.
public sealed record PageUpdateRequest(
    [property: JsonRequired] string Name,
    [property: JsonRequired] string ShortName,
    [property: JsonRequired] string Purpose,
    [property: JsonRequired] string Text,
    [property: JsonRequired] long Revision,
    IReadOnlyList<string>? Files = null)
{
    // Every field set, as IPageCommands.UpdateAsync reads it.
    public PagePatch ToPatch() => new(Name, ShortName, Purpose, Text, Files);
}
