using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Decks.Folders;

namespace SlideWorks.WebApi.Tests.Support;

// Writes a deck's parent, folders and placements straight to the database, for tests only, so a test can start from a
// family or a filed deck without the routes that make one. It checks none of the rules those routes keep. Tests still read
// through public routes. A person must have signed in (made any request) before a folder or placement of theirs is written.
public static class FamilySeed
{
    // Puts the deck inside the parent. The two may have different owners.
    public static Task PutInsideAsync(WebApplicationFactory<ApiMarker> factory, string deckId, string parentId)
        => WriteAsync(factory, async (db, _) =>
        {
            // ParentId has no foreign key, so this is what stops a wrong id from seeding a family that isn't one.
            await DeckAsync(db, parentId);
            (await DeckAsync(db, deckId)).ParentId = parentId;
            return 0;
        });

    // Takes the deck out of its parent. A deck in no parent stays as it is.
    public static Task TakeOutAsync(WebApplicationFactory<ApiMarker> factory, string deckId)
        => WriteAsync(factory, async (db, _) =>
        {
            (await DeckAsync(db, deckId)).ParentId = null;
            return 0;
        });

    // A live folder of this person's. Returns its "fld_" id.
    public static Task<string> FolderAsync(WebApplicationFactory<ApiMarker> factory, TestUser user, string name)
        => WriteAsync(factory, async (db, now) =>
        {
            var id = DeckFolder.ID_PREFIX + DeckIds.New();
            db.DeckFolders.Add(new DeckFolder { Id = id, OwnerId = await UserIdAsync(db, user), Name = name, CreatedAt = now });
            return id;
        });

    // Sets this person's folder and pin for the deck, adding their row or changing the one there is.
    public static Task PlaceAsync(WebApplicationFactory<ApiMarker> factory, TestUser user, string deckId, string? folderId = null, bool pinned = false)
        => WriteAsync(factory, async (db, now) =>
        {
            var userId = await UserIdAsync(db, user);
            var row = await db.DeckPlacements.SingleOrDefaultAsync(p => p.UserId == userId && p.DeckId == deckId);
            if (row is null)
            {
                row = new DeckPlacement { UserId = userId, DeckId = deckId };
                db.DeckPlacements.Add(row);
            }
            row.FolderId = folderId;
            row.PinnedAt = pinned ? row.PinnedAt ?? now : null;
            return 0;
        });

    // A deck in Trash too, so a test can set up what a delete left behind.
    private static Task<Deck> DeckAsync(AppDbContext db, string deckId)
        => db.Decks.IgnoreQueryFilters().SingleAsync(d => d.Id == deckId);

    private static async Task<Guid> UserIdAsync(AppDbContext db, TestUser user)
        => (await db.Users.SingleAsync(u => u.Email == user.Email)).Id;

    private static async Task<T> WriteAsync<T>(WebApplicationFactory<ApiMarker> factory, Func<AppDbContext, DateTimeOffset, Task<T>> write)
    {
        await using var scope = factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var result = await write(db, scope.ServiceProvider.GetRequiredService<TimeProvider>().GetUtcNow());
        await db.SaveChangesAsync();
        return result;
    }
}
