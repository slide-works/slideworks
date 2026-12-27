using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.Decks.Mcp;

// delete_folder's result.
public sealed record DeleteFolderResult([property: JsonPropertyName("deleted")] bool Deleted);
