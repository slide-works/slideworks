namespace SlideWorks.WebApi.Features.Previews.Store;

// PUT /api/previews/{id}/files/{token}/{name}: an agent sends a preview one of its image files.
public interface IPreviewUploads
{
    Task PutAsync(string previewId, string token, string name, Stream body, long? contentLength, CancellationToken ct);
}
