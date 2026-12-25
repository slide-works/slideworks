namespace SlideWorks.WebApi.Features.Previews;

// A preview's id, and the address its image files are sent to: PUT {UploadUrl}/{name}. The address holds a token, so it
// is never logged.
public sealed record PreviewRef(string Id, string UploadUrl);
