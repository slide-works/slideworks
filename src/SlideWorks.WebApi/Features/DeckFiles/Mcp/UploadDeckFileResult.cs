using System.Text.Json.Serialization;
namespace SlideWorks.WebApi.Features.DeckFiles.Mcp;

// upload_deck_file: the file's id, the one-time address to PUT its bytes to, a ready curl line and how long the address
// stays open, in words.
public sealed record UploadDeckFileResult(
    string File,
    [property: JsonPropertyName("upload_url")] string UploadUrl,
    string Curl,
    string Expires);
