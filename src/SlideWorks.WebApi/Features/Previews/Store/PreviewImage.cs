namespace SlideWorks.WebApi.Features.Previews.Store;

// One image a preview's slides or pictures may name: an uploaded file, or a picture draft of the owner.
public sealed record PreviewImage(string BlobKey, string ContentType, long SizeBytes, DateTimeOffset StoredAt);
