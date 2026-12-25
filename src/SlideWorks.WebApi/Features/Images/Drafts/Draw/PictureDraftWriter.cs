using System.Security.Cryptography;
using Agoda.IoC.Core;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Blobs;
using SlideWorks.WebApi.Features.Previews.Data;
using SlideWorks.WebApi.Features.Previews.Store;
using SlideWorks.WebApi.Infrastructure.Rendering;

namespace SlideWorks.WebApi.Features.Images.Drafts.Draw;

// Keeps a drawn picture as a PictureDraft: its PNG in the blob store and its row. Postgres only, like the drafts.
[RegisterPerRequest(Concrete = true)]
public sealed class PictureDraftWriter(
    PostgresAppDbContext db, IBlobStore blobs, TimeProvider clock, ILogger<PictureDraftWriter> logger)
{
    private const string ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

    // Returns the draft's id. The writes take no token of the call's: a cancelled one could leave a file without its row.
    public async Task<string> AddAsync(Guid owner, string name, RenderedPicture picture)
    {
        // The length and prefix of a DeckImage id, which the draft becomes when a slide uses it.
        var id = "img_" + RandomNumberGenerator.GetString(ALPHABET, 10);
        var key = $"picture-drafts/{id}";
        using var content = new MemoryStream(picture.Png, writable: false);
        var saved = false;
        try
        {
            // Inside the try: a put can store the file and still throw.
            var size = await blobs.PutAsync(key, content, ImageTypes.PNG, CancellationToken.None);
            var now = clock.GetUtcNow();
            db.PictureDrafts.Add(new PictureDraft
            {
                Id = id,
                OwnerId = owner,
                Name = name,
                BlobKey = key,
                SizeBytes = size,
                Width = picture.Width,
                Height = picture.Height,
                CreatedAt = now,
                ExpiresAt = now + PreviewLimits.LIFETIME,
            });
            await db.SaveChangesAsync(CancellationToken.None);
            saved = true;
        }
        finally
        {
            if (!saved)
            {
                await blobs.DeleteLeftoversAsync([key], logger);
            }
        }
        return id;
    }
}
