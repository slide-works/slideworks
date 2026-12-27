using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Activity;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Database;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Realtime.Presenting;

namespace SlideWorks.WebApi.Features.Decks;

[RegisterPerRequest]
public class DeckDeletion(
    AppDbContext db,
    ICurrentActor actor,
    IDeckAccess access,
    IActivityLog activity,
    IDeckEvents events,
    ILiveLocks locks,
    IPresentations presentations,
    TimeProvider clock)
{
    public const string TOOL = "delete_deck";

    // TODO(B3): inside is ignored. The real delete checks it against the live decks inside and takes the family together.
    public async Task DeleteAsync(string deckId, bool confirmed, IReadOnlyList<string>? inside, string? tool)
    {
        if (!confirmed)
        {
            throw new BadRequestException("Confirm deletion of the specific deck before deleting it");
        }

        await using (await locks.AcquireAsync(LiveKeys.PresentLock(deckId)))
        {
            await using var transaction = await db.Database.BeginTransactionAsync();
            await db.LockAsync($"deck:{deckId}");
            if (!await access.IsOwnerAsync(deckId, actor))
            {
                throw new NotFoundException(DeckReader.NOT_FOUND);
            }
            var deck = await db.RequireDeckAsync(deckId);
            var presentation = await presentations.GetAsync(deckId);
            if (await db.AudienceSessions.AnyAsync(s => s.DeckId == deckId && s.EndedAt == null)
                || presentation?.Connected.Count > 0)
            {
                throw new ConflictException("End the live session and close the presentation before deleting the deck");
            }

            deck.Revision += 1;
            deck.UpdatedAt = clock.GetUtcNow();
            deck.DeletedAt = deck.UpdatedAt;
            await activity.RecordAsync(deckId, ActivityEntry.By(actor, tool, "deleted the deck"));
            await db.SaveChangesAsync();
            await transaction.CommitAsync();
        }

        await events.PublishAsync(new DeckChanged(deckId));
    }
}
