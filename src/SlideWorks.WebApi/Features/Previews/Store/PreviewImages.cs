using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Blobs;
using SlideWorks.WebApi.Features.Images;
using SlideWorks.WebApi.Infrastructure.Rendering;

namespace SlideWorks.WebApi.Features.Previews.Store;

// Every image that exists for one person's preview, by the name a slide uses: the preview's uploaded files, and the ids of
// the person's unexpired picture drafts. A file wins over a draft of the same name.
[RegisterPerRequest(Concrete = true)]
public sealed class PreviewImages(PostgresAppDbContext db, IBlobStore blobs, TimeProvider clock)
{
    // previewId null when the person has no preview that holds files.
    public async Task<IReadOnlyDictionary<string, PreviewImage>> OfAsync(string? previewId, Guid ownerId, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var drafts = await db.PictureDrafts.AsNoTracking().Where(d => d.OwnerId == ownerId && d.ExpiresAt > now).ToListAsync(ct);
        var images = drafts.ToDictionary(
            d => d.Id, d => new PreviewImage(d.BlobKey, ImageTypes.PNG, d.SizeBytes, d.CreatedAt), StringComparer.Ordinal);
        var files = await db.PreviewFiles.AsNoTracking().Where(f => f.PreviewId == previewId).ToListAsync(ct);
        foreach (var file in files)
        {
            images[file.Name] = new PreviewImage(file.BlobKey, file.ContentType, file.SizeBytes, file.UploadedAt);
        }
        return images;
    }

    // The files of those names that exist. A name that doesn't is left out, and the page that asks for it says so.
    public IReadOnlyList<DrawFile> Files(IReadOnlyDictionary<string, PreviewImage> images, IEnumerable<string> names)
        => [.. names.Distinct(StringComparer.Ordinal).Where(images.ContainsKey)
            .Select(name => new DrawFile(name, images[name].ContentType, ct => OpenAsync(images[name].BlobKey, ct)))];

    private async Task<Stream> OpenAsync(string key, CancellationToken ct)
        => await blobs.OpenAtAsync(key, 0, ct)
            ?? throw new RenderingFailedException("an image was replaced or deleted while the slide was drawn");
}
