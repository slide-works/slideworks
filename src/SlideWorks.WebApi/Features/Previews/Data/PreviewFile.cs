namespace SlideWorks.WebApi.Features.Previews.Data;

// An image uploaded for a preview.
public class PreviewFile
{
    public required string PreviewId { get; set; }

    public required string Name { get; set; }

    public required string ContentType { get; set; }

    public long SizeBytes { get; set; }

    // Made by the server, never from the name.
    public required string BlobKey { get; set; }

    public DateTimeOffset UploadedAt { get; set; }
}
