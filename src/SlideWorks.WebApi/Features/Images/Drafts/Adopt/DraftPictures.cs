using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Blobs;
using SlideWorks.WebApi.Features.Previews.Data;
using SlideWorks.WebApi.Features.Slides;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Images.Drafts.Adopt;

// IDraftPictures with server previews on: the drafts are PictureDraft rows, so the database is Postgres.
public sealed class DraftPictures(PostgresAppDbContext db, ICurrentActor actor, IBlobStore blobs, TimeProvider clock) : IDraftPictures
{
    public IDeckImages Over(IDeckImages images) => new ImagesAndDrafts(images, this);

    public async Task<IReadOnlyList<string>> AdoptAsync(string deckId, string layout, JsonElement slots, CancellationToken ct)
    {
        // In one order for every caller, so two calls taking the same drafts don't wait for each other's rows.
        var named = ImageIds(slots).Distinct(StringComparer.Ordinal).Order(StringComparer.Ordinal).ToList();
        if (named.Count == 0)
        {
            return [];
        }

        var own = await db.DeckImages.Where(i => i.DeckId == deckId && named.Contains(i.Id)).Select(i => i.Id).ToListAsync(ct);
        var wanted = named.Except(own, StringComparer.Ordinal).ToList();
        await TakeAsync(deckId, layout, slots, wanted, ct);
        await CopyAsync(deckId, wanted, ct);
        return wanted;
    }

    public async Task DiscardAsync(string deckId, IReadOnlyList<string> ids)
    {
        foreach (var id in ids)
        {
            await blobs.DeleteAsync(ImageStore.KeyFor(deckId, id), CancellationToken.None);
        }
    }

    // Marks every one of the drafts as the deck's, or none. The conditional update is what gives a draft to one deck: a
    // second transaction waits for the row and then no longer matches it.
    private async Task TakeAsync(string deckId, string layout, JsonElement slots, IReadOnlyList<string> ids, CancellationToken ct)
    {
        var taken = new List<string>(ids.Count);
        foreach (var id in ids)
        {
            var updated = await Usable(id).ExecuteUpdateAsync(set => set.SetProperty(d => d.UsedInDeckId, deckId), ct);
            if (updated == 0)
            {
                // The slide is refused, but the transaction may still commit other slides, so the ones taken go back.
                await db.PictureDrafts.Where(d => taken.Contains(d.Id))
                    .ExecuteUpdateAsync(set => set.SetProperty(d => d.UsedInDeckId, (string?)null), ct);
                throw new BadRequestException($"{SlideChecks.ImagePath(layout, slots, id)}: unknown image {id}");
            }

            taken.Add(id);
        }
    }

    // Copies each taken draft to the deck's own key and adds its DeckImage. Saved at once, so a later slide of the same
    // call finds the image in the deck.
    private async Task CopyAsync(string deckId, IReadOnlyList<string> ids, CancellationToken ct)
    {
        var copied = new List<string>(ids.Count);
        try
        {
            foreach (var id in ids)
            {
                var draft = await db.PictureDrafts.AsNoTracking().SingleAsync(d => d.Id == id, ct);
                await using var from = await blobs.OpenAtAsync(draft.BlobKey, 0, ct)
                    ?? throw new InvalidOperationException($"The file of picture draft {id} is missing.");
                var key = ImageStore.KeyFor(deckId, id);
                copied.Add(id);
                var size = await blobs.PutAsync(key, from, ImageTypes.PNG, ct);
                db.DeckImages.Add(new DeckImage
                {
                    Id = id,
                    DeckId = deckId,
                    Name = draft.Name,
                    ContentType = ImageTypes.PNG,
                    SizeBytes = size,
                    StoragePath = key,
                    UploadedAt = clock.GetUtcNow(),
                });
            }

            await db.SaveChangesAsync(ct);
        }
        catch
        {
            // The caller never gets these ids, so it can't discard them.
            await DiscardAsync(deckId, copied);
            throw;
        }
    }

    // The caller's own draft with this id that no deck has and that has not expired.
    private IQueryable<PictureDraft> Usable(string id)
    {
        var owner = actor.PresenterId;
        var now = clock.GetUtcNow();
        return db.PictureDrafts.Where(d => d.Id == id && d.OwnerId == owner && d.UsedInDeckId == null && d.ExpiresAt > now);
    }

    // The id in every image object of the slots: {"image": "<id>", "alt": "…"}.
    private static IEnumerable<string> ImageIds(JsonElement element)
    {
        if (element.ValueKind == JsonValueKind.Array)
        {
            return element.EnumerateArray().SelectMany(ImageIds);
        }
        if (element.ValueKind != JsonValueKind.Object)
        {
            return [];
        }

        var inner = element.EnumerateObject().SelectMany(property => ImageIds(property.Value));
        return element.TryGetProperty("image", out var id) && id.ValueKind == JsonValueKind.String && element.TryGetProperty("alt", out _)
            ? inner.Prepend(id.GetString()!)
            : inner;
    }

    private sealed class ImagesAndDrafts(IDeckImages images, DraftPictures drafts) : IDeckImages
    {
        public async Task<bool> ExistsAsync(string deckId, string imageId)
            => await images.ExistsAsync(deckId, imageId) || await drafts.Usable(imageId).AnyAsync();
    }
}
