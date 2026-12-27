using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Decks.Folders;
using SlideWorks.WebApi.Tests.Sharing;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Decks;

// The stored data for folders, placements and a deck's parent. No route reads or writes it yet, so these tests read the
// rows themselves.
[TestFixture]
public class DeckGroupTablesTests : ApiTestFixture
{
    [Test]
    public async Task Placement_WhenTheFolderIsMissing_ShouldBeRefusedByTheDatabase()
    {
        var deck = await SharingApi.CreateDeckAsync(Client, "Quarterly plan");
        var folder = await FamilySeed.FolderAsync(Factory, TestUser.Sam, "Talks");
        await FamilySeed.PlaceAsync(Factory, TestUser.Sam, deck, folder, pinned: true);

        await Should.ThrowAsync<DbUpdateException>(
            () => FamilySeed.PlaceAsync(Factory, TestUser.Sam, deck, DeckFolder.ID_PREFIX + DeckIds.New()));

        var stored = (await PlacementsAsync(deck)).ShouldHaveSingleItem();
        stored.FolderId.ShouldBe(folder);
        stored.PinnedAt.ShouldBe(Clock.GetUtcNow());
    }

    [Test]
    public async Task Placement_WhenTwoPeoplePlaceTheSameDeck_ShouldKeepEachPersonsOwn()
    {
        var deck = await SharingApi.CreateDeckAsync(Client, "Shared plan");
        using var alex = ClientFor(TestUser.Alex);
        await SharingApi.CreateDeckAsync(alex, "Alex's own");
        var sams = await FamilySeed.FolderAsync(Factory, TestUser.Sam, "Series");
        var alexs = await FamilySeed.FolderAsync(Factory, TestUser.Alex, "Series");

        await FamilySeed.PlaceAsync(Factory, TestUser.Sam, deck, sams);
        await FamilySeed.PlaceAsync(Factory, TestUser.Alex, deck, alexs, pinned: true);

        sams.ShouldStartWith(DeckFolder.ID_PREFIX);
        var stored = await PlacementsAsync(deck);
        stored.Select(p => (p.FolderId, p.PinnedAt)).ShouldBe(
            [(sams, null), (alexs, Clock.GetUtcNow())], ignoreOrder: true);
        stored.Select(p => p.UserId).Distinct().Count().ShouldBe(2);
    }

    [Test]
    public async Task PutInside_WhenTheDecksHaveDifferentOwners_ShouldStoreTheParent()
    {
        var parent = await SharingApi.CreateDeckAsync(Client, "Series");
        using var alex = ClientFor(TestUser.Alex);
        var deck = await SharingApi.CreateDeckAsync(alex, "Part two");

        await FamilySeed.PutInsideAsync(Factory, deck, parent);

        (await ParentOfAsync(deck)).ShouldBe(parent);
        await FamilySeed.TakeOutAsync(Factory, deck);
        (await ParentOfAsync(deck)).ShouldBeNull();
    }

    [Test]
    public async Task PutInside_WhenTheParentIsUnknown_ShouldThrowAndWriteNothing()
    {
        var deck = await SharingApi.CreateDeckAsync(Client, "Part one");

        await Should.ThrowAsync<InvalidOperationException>(() => FamilySeed.PutInsideAsync(Factory, deck, DeckIds.New()));

        (await ParentOfAsync(deck)).ShouldBeNull();
    }

    [Test]
    public async Task TakeOut_WhenTheDeckIsInNoParent_ShouldLeaveItAsItIs()
    {
        var deck = await SharingApi.CreateDeckAsync(Client, "On its own");

        await FamilySeed.TakeOutAsync(Factory, deck);

        (await ParentOfAsync(deck)).ShouldBeNull();
    }

    private async Task<List<DeckPlacement>> PlacementsAsync(string deckId)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.DeckPlacements.AsNoTracking().Where(p => p.DeckId == deckId).ToListAsync();
    }

    private async Task<string?> ParentOfAsync(string deckId)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return (await db.Decks.AsNoTracking().SingleAsync(d => d.Id == deckId)).ParentId;
    }
}
