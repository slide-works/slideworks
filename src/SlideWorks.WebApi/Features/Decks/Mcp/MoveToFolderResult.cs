using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.Decks.Mcp;

// move_to_folder's result: the deck and the folder it is in now, null for none.
public sealed record MoveToFolderResult(
    [property: JsonPropertyName("deck")] string Deck,
    [property: JsonPropertyName("folder")] string? Folder);
