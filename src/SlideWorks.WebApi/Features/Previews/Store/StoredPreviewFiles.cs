using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Infrastructure.Rendering;

namespace SlideWorks.WebApi.Features.Previews.Store;

// IPreviewFiles over the preview tables and the picture drafts.
public sealed class StoredPreviewFiles(PostgresAppDbContext db, PreviewImages images, TimeProvider clock) : IPreviewFiles
{
    public async Task<IReadOnlyList<DrawFile>> FilesAsync(Guid ownerId, string key, IReadOnlyList<string> names, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var previewId = await db.Previews.Where(p => p.OwnerId == ownerId && p.Key == key && p.ExpiresAt > now)
            .Select(p => p.Id)
            .SingleOrDefaultAsync(ct);
        return images.Files(await images.OfAsync(previewId, ownerId, ct), names);
    }
}
