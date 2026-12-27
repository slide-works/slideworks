using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Decks.Folders;
using SlideWorks.WebApi.Features.Decks.Views;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Features.Sharing.Sources;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Database;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Realtime;

namespace SlideWorks.WebApi.Features.Decks.Families;

// Moves a deck into a parent and out of one (C5). Only the deck's owner may put it inside, and only in a parent they can
// edit; the deck's owner or the parent's owner may take it out. A move is not an edit: it leaves UpdatedAt, Revision and
// the activity alone, and nobody is emailed. One transaction holds the locks of the deck, the new parent and the parent
// the caller last saw, in C1's order, then the caller's folders lock; a refusal writes nothing.
[RegisterPerRequest(For = typeof(IDeckFamilies))]
public class DeckFamilies(AppDbContext db, ICurrentActor actor, IDeckAccess access, IDeckSources sources, IDeckEvents events)
    : IDeckFamilies
{
    public const string MOVED = "This deck was moved since you last looked. Try again.";

    public const string INSIDE_ITSELF = "parent: a deck can't go inside itself";

    public const string HOLDS_DECKS = "This deck holds other decks, so it can't go inside one.";

    public const string FOLDER_NOT_FOUND = "Folder not found";

    public static string AlreadyInside(string title) => $"\"{title}\" is already inside another deck. Groups go one level deep.";

    public static string CantPutInside(string title) => $"You can't put a deck inside \"{title}\".";

    public Task<DeckMoveResult> MoveAsync(string deckId, DeckMoveRequest request)
        => MoveAsync(deckId, request.ParentId, request.FromParentId, request.FolderId, followFamily: false);

    // The parent is read before the locks, because it names one of them; the move reads it again under them and refuses if
    // it changed (C1).
    public async Task<DeckMoveResult> SetParentAsync(string deckId, string? parentId)
    {
        var current = await (
                from deck in db.Decks.AsNoTracking()
                where deck.Id == deckId
                from parent in db.Decks
                where parent.Id == deck.ParentId
                select parent.Id)
            .SingleOrDefaultAsync();
        return await MoveAsync(deckId, parentId, current, folderId: null, followFamily: true);
    }

    // With followFamily the folder a deck is left in is worked out here and folderId is not read.
    private async Task<DeckMoveResult> MoveAsync(string deckId, string? parentId, string? fromParentId, string? folderId, bool followFamily)
    {
        var me = actor.PresenterId ?? throw new NotFoundException(DeckReader.NOT_FOUND);
        DeckMoveResult result;
        List<string> changed = [];
        await using (var transaction = await db.Database.BeginTransactionAsync())
        {
            var locked = new[] { deckId, parentId, fromParentId }.OfType<string>().Distinct(StringComparer.Ordinal).Order(StringComparer.Ordinal);
            foreach (var id in locked)
            {
                await db.LockAsync($"deck:{id}");
            }
            await db.LockAsync($"folders:{me}");

            // Who may make this move. A parent in Trash counts as no parent: the query filter leaves it out.
            var deck = await db.RequireDeckAsync(deckId);
            var current = deck.ParentId is null ? null : await db.Decks.AsNoTracking().SingleOrDefaultAsync(d => d.Id == deck.ParentId);
            var target = parentId is null ? null : await db.Decks.AsNoTracking().SingleOrDefaultAsync(d => d.Id == parentId);
            var mine = deck.OwnerId == me;
            var allowed = parentId is null
                ? mine || current?.OwnerId == me
                : mine && target != null && await access.CanEditAsync(target.Id, actor);
            if (!allowed)
            {
                throw new NotFoundException(DeckReader.NOT_FOUND);
            }

            if (fromParentId != current?.Id)
            {
                throw new ConflictException(MOVED);
            }
            var previousFolderId = await StoredFolderAsync(me, deckId);
            var previousParentId = current != null && mine && await access.CanEditAsync(current.Id, actor) ? current.Id : null;
            if (target != null && target.Id == current?.Id)
            {
                return new DeckMoveResult(target.Id, previousParentId, previousFolderId, NewAccess: null);
            }
            if (target != null)
            {
                await RequireCanHoldAsync(target, deck, me);
            }

            var before = (await sources.ReachAsync([deckId]))[deckId];
            if (target != null || current != null)
            {
                deck.ParentId = target?.Id;
                await db.SaveChangesAsync();
                changed = new[] { deckId, current?.Id, target?.Id }.OfType<string>().ToList();
            }

            // set_parent's "none" for a deck in no parent writes nothing.
            if (target is null && (current != null || !followFamily) && await InLibraryAsync(deck, me))
            {
                var folder = followFamily ? await FamilyFolderAsync(current!, me, previousFolderId) : folderId;
                await PlaceAsync(me, deckId, folder);
            }

            SharingSummary? newAccess = null;
            if (target != null && (await sources.ReachAsync([deckId]))[deckId].GivesMoreThan(before))
            {
                newAccess = (await sources.ThroughParentAsync(deckId))?.ToSummary();
            }
            await transaction.CommitAsync();
            result = new DeckMoveResult(target?.Id, previousParentId, previousFolderId, newAccess);
        }

        foreach (var id in changed)
        {
            await events.PublishAsync(new DeckChanged(id));
        }
        return result;
    }

    // The refusals about the two decks, in C5's order. A caller who can't see what the new parent is inside is told no
    // reason, so nothing shows them there is a deck above it.
    private async Task RequireCanHoldAsync(Deck target, Deck deck, Guid me)
    {
        if (target.Id == deck.Id)
        {
            throw new BadRequestException(INSIDE_ITSELF);
        }
        if (await db.Decks.AnyAsync(d => d.ParentId == deck.Id))
        {
            throw new ConflictException(HOLDS_DECKS);
        }
        var above = target.ParentId is null ? null : await db.Decks.AsNoTracking().SingleOrDefaultAsync(d => d.Id == target.ParentId);
        if (above != null)
        {
            var told = target.OwnerId == me || await InLibraryAsync(above, me);
            throw new ConflictException(told ? AlreadyInside(target.Title) : CantPutInside(target.Title));
        }
    }

    // In the caller's library (C2): they own it, or it is shared with them by name.
    private async Task<bool> InLibraryAsync(Deck deck, Guid me)
        => deck.OwnerId == me
            || (!string.IsNullOrWhiteSpace(actor.Email) && (await sources.NamedToAsync(actor.Email)).ContainsKey(deck.Id));

    // The folder the family was in for the caller; out of a parent hidden from them, the deck's own stored one.
    private async Task<string?> FamilyFolderAsync(Deck parent, Guid me, string? ownFolderId)
        => await InLibraryAsync(parent, me) ? await StoredFolderAsync(me, parent.Id) : ownFolderId;

    // The caller's stored folder for a deck while it is live, else null.
    private Task<string?> StoredFolderAsync(Guid me, string deckId)
        => (from placement in db.DeckPlacements
            where placement.UserId == me && placement.DeckId == deckId
            join folder in db.DeckFolders on placement.FolderId equals folder.Id
            where folder.OwnerId == me && folder.DeletedAt == null
            select folder.Id)
            .SingleOrDefaultAsync();

    // Sets the caller's folder for the deck and keeps their pin. A folder that isn't one of their live ones is refused.
    private async Task PlaceAsync(Guid me, string deckId, string? folderId)
    {
        if (folderId != null && !await db.DeckFolders.AnyAsync(f => f.Id == folderId && f.OwnerId == me && f.DeletedAt == null))
        {
            throw new NotFoundException(FOLDER_NOT_FOUND);
        }
        var row = await db.DeckPlacements.SingleOrDefaultAsync(p => p.UserId == me && p.DeckId == deckId);
        if (row is null)
        {
            if (folderId is null)
            {
                return;
            }
            row = new DeckPlacement { UserId = me, DeckId = deckId };
            db.DeckPlacements.Add(row);
        }
        row.FolderId = folderId;
        await db.SaveChangesAsync();
    }
}
