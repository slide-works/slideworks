using System.Text.Json.Serialization;
namespace SlideWorks.WebApi.Features.DeckFiles.Mcp;

// One file as list_deck_files returns it: slides by number, and an address that downloads the listed version.
public sealed record ListedDeckFile(
    string File,
    string Name,
    string Size,
    int Version,
    IReadOnlyList<int> Slides,
    string? Note,
    [property: JsonPropertyName("download_url")] string DownloadUrl);
