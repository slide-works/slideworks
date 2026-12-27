using System.Text.Json.Serialization;
using SlideWorks.WebApi.Features.Decks.Folders.Views;

namespace SlideWorks.WebApi.Features.Decks.Mcp;

// create_folder's and rename_folder's result: the folder's id and name.
public sealed record FolderResult(
    [property: JsonPropertyName("id")] string Id,
    [property: JsonPropertyName("name")] string Name)
{
    public static FolderResult From(DeckFolderView folder) => new(folder.Id, folder.Name);
}
