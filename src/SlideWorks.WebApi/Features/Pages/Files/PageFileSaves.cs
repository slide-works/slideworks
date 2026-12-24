using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Blobs;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Pages.Data;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Pages.Files;

[RegisterPerRequest(For = typeof(IPageFileSaves))]
public sealed class PageFileSaves(AppDbContext db, IBlobStore blobs, TimeProvider clock) : IPageFileSaves
{
    public async Task SetAsync(ICurrentActor actor, string pageId, IReadOnlyList<string> fileIds)
    {
        if (fileIds.Count > PageLimits.FILES_MAX)
        {
            throw PageFileRules.TooMany();
        }
        var me = actor.PresenterId ?? throw PageFileRules.Unknown();
        var found = await db.PageFiles.AsNoTracking()
            // A file already on the page stays, whoever added it; an unattached one is its uploader's alone.
            .Where(f => fileIds.Contains(f.Id) && f.DeletedAt == null && (f.PageId == pageId || (f.PageId == null && f.OwnerId == me)))
            .ToDictionaryAsync(f => f.Id);
        if (fileIds.Any(id => id is null || !found.ContainsKey(id)))
        {
            throw PageFileRules.Unknown();
        }
        var taken = fileIds.Select(id => found[id].Name).GroupBy(name => name, StringComparer.OrdinalIgnoreCase).FirstOrDefault(g => g.Count() > 1);
        if (taken is not null)
        {
            throw PageFileRules.NameTaken(taken.Key);
        }

        // One conditional update: a file another save has just joined to its page is no longer there to take.
        var joining = found.Values.Where(f => f.PageId is null).Select(f => f.Id).ToList();
        var joined = await db.PageFiles
            .Where(f => joining.Contains(f.Id) && f.PageId == null && f.DeletedAt == null && f.OwnerId == me)
            .ExecuteUpdateAsync(set => set.SetProperty(f => f.PageId, pageId));
        if (joined != joining.Count)
        {
            throw PageFileRules.Unknown();
        }

        var now = clock.GetUtcNow();
        var order = fileIds.ToList();
        foreach (var file in await db.PageFiles.Where(f => f.PageId == pageId && f.DeletedAt == null).ToListAsync())
        {
            var position = order.IndexOf(file.Id);
            if (position < 0)
            {
                file.DeletedAt = now;
            }
            else
            {
                file.Position = position;
            }
        }
        await db.SaveChangesAsync();
    }

    public async Task CopyAsync(ICurrentActor actor, string fromPageId, string toPageId)
    {
        var me = actor.PresenterId ?? throw new NotFoundException($"No page {fromPageId}.");
        var sources = await db.PageFiles.AsNoTracking()
            .Where(f => f.PageId == fromPageId && f.DeletedAt == null)
            .OrderBy(f => f.Position)
            .ToListAsync();
        if (sources.Count == 0)
        {
            return;
        }
        var myName = await db.Users.AsNoTracking().Where(u => u.Id == me).Select(u => u.Name).SingleAsync();
        var now = clock.GetUtcNow();
        foreach (var source in sources)
        {
            var id = PageFileRecord.ID_PREFIX + DeckIds.New();
            await CopyBlobAsync(source, id);
            db.PageFiles.Add(new PageFileRecord
            {
                Id = id,
                OwnerId = me,
                PageId = toPageId,
                Name = source.Name,
                Bytes = source.Bytes,
                Sha256 = source.Sha256,
                IsText = source.IsText,
                ContentType = source.ContentType,
                Position = source.Position,
                CreatedAt = now,
                ChangedByName = myName,
                ChangedVia = actor.Via,
            });
        }
        await db.SaveChangesAsync();
    }

    // Read whole before it is written, so one store is never read and written at once.
    private async Task CopyBlobAsync(PageFileRecord source, string id)
    {
        var blob = await blobs.GetAsync(PageFileRules.BlobKeyOf(source.Id), CancellationToken.None)
            ?? throw new InvalidOperationException($"Page file {source.Id} has no blob.");
        using var buffer = new MemoryStream();
        await using (blob.Content)
        {
            await blob.Content.CopyToAsync(buffer);
        }
        buffer.Position = 0;
        await blobs.PutAsync(PageFileRules.BlobKeyOf(id), buffer, source.ContentType, CancellationToken.None);
    }
}
