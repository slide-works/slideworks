using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.Pages.Mcp;

// upload_page_file: the one-time address to PUT the file's bytes to, a ready curl line for it and how long the address stays
// open, in words.
public sealed record UploadPageFileResult(
    [property: JsonPropertyName("upload_url")] string UploadUrl,
    string Curl,
    string Expires);
