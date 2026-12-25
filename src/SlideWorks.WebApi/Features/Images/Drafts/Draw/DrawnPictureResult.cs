using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.Images.Drafts.Draw;

// image_guide with a picture, when the server draws. The picture itself is the answer's image content.
public sealed record DrawnPictureResult(
    string Id,
    int Width,
    int Height,
    [property: JsonPropertyName("expires_in_seconds")] int ExpiresInSeconds);
