namespace SlideWorks.WebApi.Features.Join;

// The bytes of a guest's download. Content is seekable, so ranges work; VersionId becomes the strong ETag, so a download
// that goes on after a new version starts again.
public sealed record GuestFileContent(string Name, Guid VersionId, Stream Content);
