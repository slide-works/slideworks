using Agoda.IoC.Core;
using SlideWorks.WebApi.Features.Images;
using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Features.Previews.Store;

// With server previews off there is no preview to send a file to.
[RegisterPerRequest(For = typeof(IPreviewUploads), Factory = typeof(PreviewUploadsRegistration))]
public sealed class NoPreviewUploads : IPreviewUploads
{
    public Task PutAsync(string previewId, string token, string name, Stream body, long? contentLength, CancellationToken ct)
        => throw new NotFoundException(ImageUploads.UPLOAD_NOT_FOUND);
}
