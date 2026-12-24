using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.Images.Drafts.Draw;

// image_guide with a kind and no picture, when the server draws. UploadUrl is what each screenshot's name is added to.
public sealed record ImageGuideUploadResult(
    string Guide,
    [property: JsonPropertyName("upload_url")] string UploadUrl,
    [property: JsonPropertyName("expires_in_seconds")] int ExpiresInSeconds);
