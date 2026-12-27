using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Decks.Folders.Views;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Features.Sharing.Sources;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Database;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Decks.Folders;

// The caller's folders and pins (C4). Every write runs in one transaction that holds the caller's folders lock from what it
// reads to what it writes, so two requests at once can't take the same name, pass the limit or add the same placement
// twice. Nobody else sees any of it, so there is no activity entry and no event.
[RegisterPerRequest(For = typeof(IDeckFolders))]
public class DeckFolders(AppDbContext db, ICurrentActor actor, IDeckAccess access, IDeckSources sources, TimeProvider clock) : IDeckFolders
{
    public const int MAX_FOLDERS = 100;

    public const string NOT_FOUND = "Folder not found";

    public const string FOLLOWS = "This deck follows the deck it is inside.";

    public async Task<DeckFolderView> CreateAsync(string? name)
    {
        var userId = UserId();
        var trimmed = Name(name);
        await using var transaction = await db.Database.BeginTransactionAsync();
        await LockAsync(userId);
        var live = await LiveFoldersAsync(userId);
        RequireFree(live, trimmed);
        if (live.Count >= MAX_FOLDERS)
        {
            throw new BadRequestException($"folders: up to {MAX_FOLDERS}");
        }

        var folder = new DeckFolder { Id = DeckFolder.ID_PREFIX + DeckIds.New(), OwnerId = userId, Name = trimmed, CreatedAt = clock.GetUtcNow() };
        db.DeckFolders.Add(folder);
        await db.SaveChangesAsync();
        await transaction.CommitAsync();
        return new DeckFolderView(folder.Id, folder.Name);
    }

    public async Task<DeckFolderView> RenameAsync(string folderId, string? name)
    {
        var userId = UserId();
        await using var transaction = await db.Database.BeginTransactionAsync();
        await LockAsync(userId);
        var live = await LiveFoldersAsync(userId);
        var folder = Require(live, folderId);
        var trimmed = Name(name);
        RequireFree(live.Where(other => other != folder), trimmed);
        folder.Name = trimmed;
        await db.SaveChangesAsync();
        await transaction.CommitAsync();
        return new DeckFolderView(folder.Id, folder.Name);
    }

    public async Task DeleteAsync(string folderId)
    {
        var userId = UserId();
        await using var transaction = await db.Database.BeginTransactionAsync();
        await LockAsync(userId);
        // The placements that name it stay as they are: a deleted folder reads as no folder.
        Require(await LiveFoldersAsync(userId), folderId).DeletedAt = clock.GetUtcNow();
        await db.SaveChangesAsync();
        await transaction.CommitAsync();
    }

    public async Task MoveDeckAsync(string deckId, string? folderId)
    {
        var userId = UserId();
        await using var transaction = await db.Database.BeginTransactionAsync();
        await LockAsync(userId);
        await RequireInLibraryAsync(deckId);
        await RequireNotFollowingAsync(deckId);
        if (folderId is not null)
        {
            Require(await LiveFoldersAsync(userId), folderId);
        }

        (await PlacementAsync(userId, deckId)).FolderId = folderId;
        await db.SaveChangesAsync();
        await transaction.CommitAsync();
    }

    public async Task SetPinnedAsync(string deckId, bool pinned)
    {
        var userId = UserId();
        await using var transaction = await db.Database.BeginTransactionAsync();
        await LockAsync(userId);
        await RequireInLibraryAsync(deckId);
        var placement = await PlacementAsync(userId, deckId);
        placement.PinnedAt = pinned ? placement.PinnedAt ?? clock.GetUtcNow() : null;
        await db.SaveChangesAsync();
        await transaction.CommitAsync();
    }

    private Guid UserId() => actor.PresenterId ?? throw new InvalidOperationException("Folders and pins need a signed-in caller.");

    private Task LockAsync(Guid userId) => db.LockAsync($"folders:{userId}");

    // In the caller's library (C2): their own, or shared with them by name, a team or a parent of theirs. A link isn't enough.
    private async Task<bool> InLibraryAsync(string deckId)
        => await access.IsOwnerAsync(deckId, actor)
            || (actor.Email is { } email && await sources.IsNamedToAsync(deckId, email));

    private async Task RequireInLibraryAsync(string deckId)
    {
        if (!await InLibraryAsync(deckId))
        {
            throw new NotFoundException(DeckReader.NOT_FOUND);
        }
    }

    // A deck follows its parent when the caller has the parent too (C3). A parent in Trash is in nobody's library.
    private async Task RequireNotFollowingAsync(string deckId)
    {
        var parentId = await db.Decks.Where(d => d.Id == deckId).Select(d => d.ParentId).SingleOrDefaultAsync();
        if (parentId is not null && await InLibraryAsync(parentId))
        {
            throw new ConflictException(FOLLOWS);
        }
    }

    private Task<List<DeckFolder>> LiveFoldersAsync(Guid userId)
        => db.DeckFolders.Where(f => f.OwnerId == userId && f.DeletedAt == null).ToListAsync();

    // The caller's placement of the deck, added when there is none. The folders lock keeps a second request from adding it too.
    private async Task<DeckPlacement> PlacementAsync(Guid userId, string deckId)
    {
        var placement = await db.DeckPlacements.SingleOrDefaultAsync(p => p.UserId == userId && p.DeckId == deckId);
        if (placement is null)
        {
            placement = new DeckPlacement { UserId = userId, DeckId = deckId };
            db.DeckPlacements.Add(placement);
        }
        return placement;
    }

    // Someone else's folder and a deleted one read like an unknown one.
    private static DeckFolder Require(IEnumerable<DeckFolder> live, string folderId)
        => live.SingleOrDefault(f => f.Id == folderId) ?? throw new NotFoundException(NOT_FOUND);

    private static string Name(string? name)
    {
        var trimmed = name?.Trim();
        if (string.IsNullOrEmpty(trimmed))
        {
            throw new BadRequestException("name: give the folder a name");
        }
        return trimmed.Length <= DeckFolder.NAME_MAX
            ? trimmed
            : throw new BadRequestException($"name: up to {DeckFolder.NAME_MAX} characters");
    }

    // Compared here and not in SQL: SQLite and Postgres fold letters differently.
    private static void RequireFree(IEnumerable<DeckFolder> others, string name)
    {
        if (others.Any(f => string.Equals(f.Name, name, StringComparison.OrdinalIgnoreCase)))
        {
            throw new ConflictException($"You already have a folder called \"{name}\".");
        }
    }
}
