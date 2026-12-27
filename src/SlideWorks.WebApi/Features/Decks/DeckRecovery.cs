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
            .Select(d => new { d.Id, d.Title, d.DeletedWithId, d.UpdatedAt, DeletedAt = d.DeletedAt!.Value })
            .ToListAsync();
        // A family is one row, the parent's: the decks that went with it are named in it, newest first. DeletedWithId counts
        // only while the two share their DeletedAt, as one delete writes it: a server without families restores one row and
        // leaves it set, and either deck may have been deleted again since.
        var deletedAt = decks.ToDictionary(d => d.Id, d => d.DeletedAt, StringComparer.Ordinal);
        var withParent = decks
            .Where(d => d.DeletedWithId != null && deletedAt.TryGetValue(d.DeletedWithId, out var parentAt) && parentAt == d.DeletedAt)
            .ToList();
        var inside = withParent
            .OrderByDescending(d => d.UpdatedAt)
            .ThenBy(d => d.Id, StringComparer.Ordinal)
            .ToLookup(d => d.DeletedWithId!, d => d.Title, StringComparer.Ordinal);
        return new DecksTrashView(decks.Except(withParent).Select(d =>
            new DeletedDeckRow(d.Id, d.Title, DeletedLabel(dates.Ago(d.DeletedAt)), [.. inside[d.Id]])).ToList());
    }

    // "Deleted 5 min ago": on its own a time does not say what happened then.
    private static string DeletedLabel(string ago) => $"Deleted {(ago == "Yesterday" ? "yesterday" : ago)}";

    // Brings back the deck and exactly the decks that went to Trash with it, and answers how many those are (C6).
    public async Task<int> RestoreAsync(string deckId, bool confirmed, string? tool)
    {
        if (!confirmed)
        {
            throw new BadRequestException("Confirm restoration of the specific deck and its previous sharing before restoring it");
        }

        // What to lock, read first. Nothing is answered from it: the owner check comes under the locks.
        var presenterId = actor.PresenterId;
        var read = await db.Decks.IgnoreQueryFilters()
            .Where(d => d.Id == deckId && d.OwnerId == presenterId)
            .Select(d => new { d.ParentId, d.DeletedWithId })
            .SingleOrDefaultAsync();
        var readWent = await WentWith(deckId).Select(d => d.Id).ToListAsync();
        string[] restoring = [deckId, .. readWent];
        var readNaming = read is null ? [] : await StillNaming(restoring).Select(d => d.Id).ToListAsync();

        List<string> changed;
        int count;
        await using (await DeckDeletion.LockPresentingAsync(locks, restoring))
        {
            await using var transaction = await db.Database.BeginTransactionAsync();
            string?[] named = [read?.ParentId, read?.DeletedWithId];
            await db.LockDecksAsync([.. restoring, .. readNaming, .. named.OfType<string>()]);
            if (!await access.IsDeletedOwnerAsync(deckId, actor))
            {
                throw new NotFoundException(DeckReader.NOT_FOUND);
            }
            var deck = await db.Decks.IgnoreQueryFilters().SingleOrDefaultAsync(d => d.Id == deckId && d.DeletedAt != null)
                ?? throw new NotFoundException(DeckReader.NOT_FOUND);
            // Only the delete that took both keeps the deck with its parent.
            if (deck.DeletedWithId is { } withId
                && await db.Decks.IgnoreQueryFilters().Where(d => d.Id == withId && d.DeletedAt == deck.DeletedAt).Select(d => d.Title).SingleOrDefaultAsync() is { } title)
            {
                throw new ConflictException($"This deck went to Trash with \"{title}\". Restore that deck to bring it back.");
            }
            var went = await WentWith(deckId).ToListAsync();
            var naming = await StillNaming([deckId, .. went.Select(d => d.Id)]).ToListAsync();
            if (deck.ParentId != read?.ParentId || deck.DeletedWithId != read?.DeletedWithId
                || !went.Select(d => d.Id).ToHashSet(StringComparer.Ordinal).SetEquals(readWent)
                || !naming.Select(d => d.Id).ToHashSet(StringComparer.Ordinal).SetEquals(readNaming))
            {
                throw new ConflictException("This deck changed since you last looked. Try again.");
            }

            // Back inside its parent if that is still live, top level and one the owner can edit; else at top level.
            var parentId = deck.ParentId;
            if (parentId != null
                && !(await db.Decks.AnyAsync(p => p.Id == parentId && !db.Decks.Any(above => above.Id == p.ParentId))
                    && await access.CanEditAsync(parentId, actor)))
            {
                deck.ParentId = null;
            }

            // A live deck can name one that is coming back only if a server without families deleted it, or restored it for a
            // while. It comes out: it was top level all that time, may hold decks now, and may be someone else's (D18).
            foreach (var other in naming)
            {
                other.ParentId = null;
            }

            deck.UpdatedAt = clock.GetUtcNow();
            await BringBackAsync(deck, tool);
            // UpdatedAt stays on the decks that went with it, as it did when they were deleted.
            foreach (var inside in went)
            {
                await BringBackAsync(inside, tool);
            }
            await transaction.CommitAsync();

            count = went.Count;
            changed = [deckId, .. went.Select(d => d.Id), .. naming.Select(d => d.Id)];
            if (deck.ParentId != null)
            {
                changed.Add(deck.ParentId);
            }
        }

        foreach (var id in changed)
        {
            await events.PublishAsync(new DeckChanged(id));
        }
        return count;
    }

    private IQueryable<Deck> WentWith(string deckId)
    {
        var presenterId = actor.PresenterId;
        return db.Decks.IgnoreQueryFilters().Where(d => d.DeletedWithId == deckId && d.DeletedAt != null && d.OwnerId == presenterId
            && db.Decks.IgnoreQueryFilters().Any(p => p.Id == deckId && p.DeletedAt == d.DeletedAt));
    }

    private IQueryable<Deck> StillNaming(IReadOnlyCollection<string> deckIds)
        => db.Decks.Where(d => d.ParentId != null && deckIds.Contains(d.ParentId));

    private async Task BringBackAsync(Deck deck, string? tool)
    {
        deck.DeletedAt = null;
        deck.DeletedWithId = null;
        deck.Revision += 1;
        await activity.RecordAsync(deck.Id, ActivityEntry.By(actor, tool, "restored the deck"));
        await db.SaveChangesAsync();
    }
}
