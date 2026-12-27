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
    public const string INSIDE_CHANGED = "decksInsideChanged";

    // A parent takes its owner's decks to Trash with it, all or none, and everyone else's come out and stay (C6). inside is the
    // ids of the owner's decks inside that the person was shown. A deck that holds none locks only itself.
    public async Task<(int DecksInside, int DecksMovedOut)> DeleteAsync(string deckId, bool confirmed, IReadOnlyList<string>? inside, string? tool)
    {
        if (!confirmed)
        {
            throw new BadRequestException("Confirm deletion of the specific deck before deleting it");
        }

        Deletion? done;
        do
        {
            done = await TryDeleteAsync(deckId, inside ?? [], tool);
        }
        while (done is null);

        foreach (var changed in done.Changed)
        {
            await events.PublishAsync(new DeckChanged(changed));
        }
        return (done.DecksInside, done.DecksMovedOut);
    }

    // Takes the presenting locks of these decks, in the order every caller of more than one must use (C6).
    public static async Task<IAsyncDisposable> LockPresentingAsync(ILiveLocks locks, IEnumerable<string> deckIds)
    {
        var held = new HeldLocks();
        try
        {
            foreach (var id in deckIds.Order(StringComparer.Ordinal))
            {
                held.Add(await locks.AcquireAsync(LiveKeys.PresentLock(id)));
            }
        }
        catch
        {
            await held.DisposeAsync();
            throw;
        }
        return held;
    }

    // C1's order: sorted here, never by the database, whose collation orders mixed-case ids differently.
    public static async Task LockDecksAsync(AppDbContext db, IEnumerable<string> deckIds)
    {
        foreach (var id in deckIds.Order(StringComparer.Ordinal))
        {
            await db.LockAsync($"deck:{id}");
        }
    }

    // Null when only other people's decks inside changed between the read and the locks: nothing is written, and the caller
    // starts again with the new list.
    private async Task<Deletion?> TryDeleteAsync(string deckId, IReadOnlyList<string> shown, string? tool)
    {
        var ownerId = actor.PresenterId;
        var read = await InsideAsync(deckId);
        var readMine = read.Where(d => d.OwnerId == ownerId).Select(d => d.Id).ToHashSet(StringComparer.Ordinal);

        await using var presenting = await LockPresentingAsync(locks, [deckId, .. readMine]);
        await using var transaction = await db.Database.BeginTransactionAsync();
        await LockDecksAsync(db, [deckId, .. read.Select(d => d.Id)]);
        if (!await access.IsOwnerAsync(deckId, actor))
        {
            throw new NotFoundException(DeckReader.NOT_FOUND);
        }

        var held = await InsideAsync(deckId);
        var mine = held.Where(d => d.OwnerId == ownerId).ToList();
        var mineIds = mine.Select(d => d.Id).ToHashSet(StringComparer.Ordinal);
        if (!mineIds.SetEquals(readMine))
        {
            throw DecksInsideChanged(mine, tool);
        }
        var others = held.Where(d => d.OwnerId != ownerId).Select(d => d.Id).ToList();
        if (!others.ToHashSet(StringComparer.Ordinal).SetEquals(read.Where(d => d.OwnerId != ownerId).Select(d => d.Id)))
        {
            return null;
        }
        if (!mineIds.SetEquals(shown))
        {
            throw DecksInsideChanged(mine, tool);
        }

        if (await IsPresentedAsync(deckId))
        {
            throw new ConflictException("End the live session and close the presentation before deleting the deck");
        }
        foreach (var inside in mine)
        {
            if (await IsPresentedAsync(inside.Id))
            {
                throw new ConflictException($"\"{inside.Title}\" is being presented. End its live session and close the presentation before deleting.");
            }
        }

        // One time for the whole family, so Trash sorts it as one.
        var now = clock.GetUtcNow();
        var deck = await db.RequireDeckAsync(deckId);
        deck.UpdatedAt = now;
        await TrashAsync(deck, now, tool);
        // UpdatedAt stays on the decks inside: they weren't edited, and Trash names them by it, newest first.
        foreach (var inside in await db.Decks.Where(d => mineIds.Contains(d.Id)).ToListAsync())
        {
            inside.DeletedWithId = deckId;
            await TrashAsync(inside, now, tool);
        }
        foreach (var other in await db.Decks.Where(d => others.Contains(d.Id)).ToListAsync())
        {
            other.ParentId = null;
        }
        await db.SaveChangesAsync();
        // A deck deleted alone from inside a live parent: that parent re-reads too.
        var parentId = deck.ParentId;
        var liveParent = parentId != null && await db.Decks.AnyAsync(d => d.Id == parentId) ? parentId : null;
        await transaction.CommitAsync();

        string[] changed = [deckId, .. mineIds, .. others];
        return new Deletion(liveParent is null ? changed : [.. changed, liveParent], mine.Count, others.Count);
    }

    // The live decks inside a deck of the caller's, newest change first; none for anyone else's.
    private Task<List<InsideDeck>> InsideAsync(string deckId)
    {
        var ownerId = actor.PresenterId;
        return db.Decks.AsNoTracking()
            .Where(d => d.ParentId == deckId && db.Decks.Any(p => p.Id == deckId && p.OwnerId == ownerId))
            .OrderByDescending(d => d.UpdatedAt)
            .ThenBy(d => d.Id)
            .Select(d => new InsideDeck(d.Id, d.OwnerId, d.Title))
            .ToListAsync();
    }

    private async Task<bool> IsPresentedAsync(string deckId)
    {
        var presentation = await presentations.GetAsync(deckId);
        return await db.AudienceSessions.AnyAsync(s => s.DeckId == deckId && s.EndedAt == null)
            || presentation?.Connected.Count > 0;
    }

    private async Task TrashAsync(Deck deck, DateTimeOffset now, string? tool)
    {
        deck.Revision += 1;
        deck.DeletedAt = now;
        await activity.RecordAsync(deck.Id, ActivityEntry.By(actor, tool, "deleted the deck"));
    }

    // The page tells this 409 from the others by its code. An agent also gets each deck's id and title (D14), in a
    // ConflictException because that is what a tool turns into its answer.
    private static Exception DecksInsideChanged(IReadOnlyList<InsideDeck> mine, string? tool)
    {
        var message = mine.Count switch
        {
            0 => "None of your decks are inside this one any more. Look again and confirm.",
            1 => "This deck holds 1 deck, and it goes to Trash with it. Look at the list and confirm again.",
            _ => $"This deck holds {mine.Count} decks, and they go to Trash with it. Look at the list and confirm again.",
        };
        if (tool is null)
        {
            return new RefusalException(StatusCodes.Status409Conflict, INSIDE_CHANGED, message);
        }
        var list = string.Join(", ", mine.Select(d => $"{d.Id} \"{d.Title}\""));
        return new ConflictException(mine.Count == 0 ? message : $"{message} Inside now: {list}");
    }

    private sealed record InsideDeck(string Id, Guid OwnerId, string Title);

    private sealed record Deletion(IReadOnlyList<string> Changed, int DecksInside, int DecksMovedOut);

    private sealed class HeldLocks : IAsyncDisposable
    {
        private readonly Stack<IAsyncDisposable> _locks = new();

        public void Add(IAsyncDisposable held) => _locks.Push(held);

        public async ValueTask DisposeAsync()
        {
            while (_locks.TryPop(out var held))
            {
                await held.DisposeAsync();
            }
        }
    }
}
