using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Activity;
using SlideWorks.WebApi.Features.Decks.Views;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Database;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Realtime.LiveState;

namespace SlideWorks.WebApi.Features.Decks;

[RegisterPerRequest]
public class DeckRecovery(
    AppDbContext db,
    ICurrentActor actor,
    IDeckAccess access,
    IActivityLog activity,
    IDeckEvents events,
    ILiveLocks locks,
    IDisplayDates dates,
    TimeProvider clock)
{
    public const string TOOL = "restore_deck";

    public async Task<DecksTrashView> ListAsync()
    {
        var presenterId = actor.PresenterId ?? throw new InvalidOperationException("Reading trash needs a signed-in caller.");
        var decks = await db.Decks.IgnoreQueryFilters().AsNoTracking()
            .Where(d => d.OwnerId == presenterId && d.DeletedAt != null)
            .OrderByDescending(d => d.DeletedAt)
            .ThenBy(d => d.Id)
            .Select(d => new { d.Id, d.Title, DeletedAt = d.DeletedAt!.Value })
            .ToListAsync();
        return new DecksTrashView(decks.Select(d =>
            // TODO(B3): the titles of the decks that went to Trash with this one.
            new DeletedDeckRow(d.Id, d.Title, DeletedLabel(dates.Ago(d.DeletedAt)), DecksInside: [])).ToList());
    }

    // "Deleted 5 min ago": on its own a time does not say what happened then.
    private static string DeletedLabel(string ago) => $"Deleted {(ago == "Yesterday" ? "yesterday" : ago)}";

    public async Task RestoreAsync(string deckId, bool confirmed, string? tool)
    {
        if (!confirmed)
        {
            throw new BadRequestException("Confirm restoration of the specific deck and its previous sharing before restoring it");
        }

        await using (await locks.AcquireAsync(LiveKeys.PresentLock(deckId)))
        {
            await using var transaction = await db.Database.BeginTransactionAsync();
            await db.LockAsync($"deck:{deckId}");
            if (!await access.IsDeletedOwnerAsync(deckId, actor))
            {
                throw new NotFoundException(DeckReader.NOT_FOUND);
            }
            var deck = await db.Decks.IgnoreQueryFilters().SingleOrDefaultAsync(d => d.Id == deckId && d.DeletedAt != null)
                ?? throw new NotFoundException(DeckReader.NOT_FOUND);
            deck.DeletedAt = null;
            deck.Revision += 1;
            deck.UpdatedAt = clock.GetUtcNow();
            await activity.RecordAsync(deckId, ActivityEntry.By(actor, tool, "restored the deck"));
            await db.SaveChangesAsync();
            await transaction.CommitAsync();
        }

        await events.PublishAsync(new DeckChanged(deckId));
    }
}
