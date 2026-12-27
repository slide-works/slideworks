using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.ApiOnly;

namespace SlideWorks.WebApi.Tests.Decks;

// SW-1922 C3: GET /api/decks answers the caller's folders, and on each of their rows the parent, the folder and the pin.
// The fixture's app is shared, so each test picks out the decks and folders it made.
[TestFixture]
public class DeckGroupsLibraryTests : ApiTestFixture
{
    private readonly SqlCommandCounter _counter = new();

    protected override Action<IServiceCollection>? ConfigureTestServices => _counter.AddTo;

    [Test]
    public async Task Library_WhenDecksHaveFoldersParentsAndPins_ShouldAnswerThem()
    {
        var parent = await CreateDeckAsync(Client, "Series");
        var inside = await CreateDeckAsync(Client, "Series, part two");
        var loose = await CreateDeckAsync(Client, "Loose");
        var talks = await FamilySeed.FolderAsync(Factory, TestUser.Sam, "talks");
        var archive = await FamilySeed.FolderAsync(Factory, TestUser.Sam, "Archive");
        var zoo = await FamilySeed.FolderAsync(Factory, TestUser.Sam, "Zoo");
        await FamilySeed.PutInsideAsync(Factory, inside, parent);
        await FamilySeed.PlaceAsync(Factory, TestUser.Sam, parent, talks, pinned: true);
        await FamilySeed.PlaceAsync(Factory, TestUser.Sam, inside, pinned: true);

        var library = await LibraryAsync(Client);

        var folders = library.GetProperty("folders").EnumerateArray()
            .Where(f => f.GetProperty("id").GetString() is var id && (id == talks || id == archive || id == zoo))
            .Select(f => (f.GetProperty("id").GetString(), f.GetProperty("name").GetString()));
        folders.ShouldBe([(archive, "Archive"), (talks, "talks"), (zoo, "Zoo")]);
        Sits(Own(library, parent)).ShouldBe((null, talks, true));
        Sits(Own(library, inside)).ShouldBe((parent, null, true));
        Sits(Own(library, loose)).ShouldBe((null, null, false));
    }

    [Test]
    public async Task Library_WhenSomeoneElseFiledTheSameDeck_ShouldAnswerOnlyMyFolderAndPin()
    {
        using var alex = ClientFor(TestUser.Alex);
        using var mira = ClientFor(TestUser.Mira);
        var deck = await CreateDeckAsync(alex, "Shared roadmap");
        await ShareAsync(alex, deck, TestUser.Sam, TestUser.Mira);
        await LibraryAsync(Client);
        await LibraryAsync(mira);
        var sams = await FamilySeed.FolderAsync(Factory, TestUser.Sam, "Sam's roadmaps");
        var miras = await FamilySeed.FolderAsync(Factory, TestUser.Mira, "Mira's reading");
        await FamilySeed.PlaceAsync(Factory, TestUser.Sam, deck, sams);
        await FamilySeed.PlaceAsync(Factory, TestUser.Mira, deck, miras, pinned: true);

        var forSam = await LibraryAsync(Client);
        var forMira = await LibraryAsync(mira);
        var forAlex = await LibraryAsync(alex);

        Sits(Shared(forSam, deck)).ShouldBe((null, sams, false));
        Sits(Shared(forMira, deck)).ShouldBe((null, miras, true));
        Sits(Own(forAlex, deck)).ShouldBe((null, null, false));
        FolderIds(forSam).ShouldContain(sams);
        forSam.GetRawText().ShouldNotContain(miras);
        forMira.GetRawText().ShouldNotContain(sams);
        forAlex.GetRawText().ShouldNotContain(sams);
        forAlex.GetRawText().ShouldNotContain(miras);
    }

    [Test]
    public async Task Library_WhenIPinnedASharedDeck_ShouldBePinnedForMeOnly()
    {
        using var alex = ClientFor(TestUser.Alex);
        using var mira = ClientFor(TestUser.Mira);
        var deck = await CreateDeckAsync(alex, "Shared handbook");
        await ShareAsync(alex, deck, TestUser.Sam, TestUser.Mira);
        await LibraryAsync(Client);
        await FamilySeed.PlaceAsync(Factory, TestUser.Sam, deck, pinned: true);

        Sits(Shared(await LibraryAsync(Client), deck)).ShouldBe((null, null, true));
        Sits(Shared(await LibraryAsync(mira), deck)).ShouldBe((null, null, false));
        Sits(Own(await LibraryAsync(alex), deck)).ShouldBe((null, null, false));
    }

    [Test]
    public async Task Library_WhenMyAccessWasTakenAway_ShouldSayNothingOfThePlacement()
    {
        using var alex = ClientFor(TestUser.Alex);
        var deck = await CreateDeckAsync(alex, "Withdrawn plans");
        await ShareAsync(alex, deck, TestUser.Sam);
        await LibraryAsync(Client);
        var folder = await FamilySeed.FolderAsync(Factory, TestUser.Sam, "Plans");
        await FamilySeed.PlaceAsync(Factory, TestUser.Sam, deck, folder, pinned: true);
        Sits(Shared(await LibraryAsync(Client), deck)).ShouldBe((null, folder, true));

        await ShareAsync(alex, deck);
        var library = await LibraryAsync(Client);

        FolderIds(library).ShouldContain(folder);
        library.GetRawText().ShouldNotContain(deck);
    }

    [Test]
    public async Task Library_WhenAFolderIsDeleted_ShouldAnswerItsDecksInNoFolder()
    {
        var deck = await CreateDeckAsync(Client, "Filed away");
        var folder = await FamilySeed.FolderAsync(Factory, TestUser.Sam, "Short lived");
        await FamilySeed.PlaceAsync(Factory, TestUser.Sam, deck, folder, pinned: true);
        Sits(Own(await LibraryAsync(Client), deck)).ShouldBe((null, folder, true));

        await WriteAsync(db => db.DeckFolders.Where(f => f.Id == folder)
            .ExecuteUpdateAsync(set => set.SetProperty(f => f.DeletedAt, Clock.GetUtcNow())));
        var library = await LibraryAsync(Client);

        FolderIds(library).ShouldNotContain(folder);
        Sits(Own(library, deck)).ShouldBe((null, null, true));
    }

    [Test]
    public async Task Library_WhenADeckIsInsideAnother_ShouldAnswerNoFolderForIt()
    {
        var parent = await CreateDeckAsync(Client, "Course");
        var inside = await CreateDeckAsync(Client, "Lesson one");
        var folder = await FamilySeed.FolderAsync(Factory, TestUser.Sam, "Teaching");
        await FamilySeed.PlaceAsync(Factory, TestUser.Sam, inside, folder);
        Sits(Own(await LibraryAsync(Client), inside)).ShouldBe((null, folder, false));

        await FamilySeed.PutInsideAsync(Factory, inside, parent);

        Sits(Own(await LibraryAsync(Client), inside)).ShouldBe((parent, null, false));
    }

    [Test]
    public async Task Library_WhenTheParentIsInTrash_ShouldAnswerTheDeckAtTopLevelInItsOwnFolder()
    {
        var parent = await CreateDeckAsync(Client, "Retired series");
        var inside = await CreateDeckAsync(Client, "Still here");
        var folder = await FamilySeed.FolderAsync(Factory, TestUser.Sam, "Keepers");
        await FamilySeed.PlaceAsync(Factory, TestUser.Sam, inside, folder);
        await FamilySeed.PutInsideAsync(Factory, inside, parent);

        // Written straight to the row, so the deck inside keeps its ParentId whatever deleting a family does.
        await WriteAsync(db => db.Decks.Where(d => d.Id == parent)
            .ExecuteUpdateAsync(set => set.SetProperty(d => d.DeletedAt, Clock.GetUtcNow())));
        var library = await LibraryAsync(Client);

        Sits(Own(library, inside)).ShouldBe((null, folder, false));
        library.GetRawText().ShouldNotContain(parent);
    }

    [Test]
    public async Task Library_WhenThereAreManyDecks_ShouldReadFoldersAndPlacementsOnceEach()
    {
        using var alex = ClientFor(TestUser.Alex);
        var shared = await CreateDeckAsync(alex, "One of Alex's");
        await ShareAsync(alex, shared, TestUser.Sam);
        foreach (var title in new[] { "First", "Second", "Third" })
        {
            await CreateDeckAsync(Client, title);
        }
        _counter.Reset();

        await LibraryAsync(Client);

        _counter.Texts.Count(sql => sql.Contains("\"DeckFolders\"")).ShouldBe(1);
        _counter.Texts.Count(sql => sql.Contains("\"DeckPlacements\"")).ShouldBe(1);
    }

    // Where a row sits for the caller.
    private static (string? ParentId, string? FolderId, bool Pinned) Sits(JsonElement row)
        => (row.GetProperty("parentId").GetString(), row.GetProperty("folderId").GetString(), row.GetProperty("pinned").GetBoolean());

    private static JsonElement Own(JsonElement library, string deckId) => Row(library, "decks", deckId);

    private static JsonElement Shared(JsonElement library, string deckId) => Row(library, "sharedWithMe", deckId);

    private static JsonElement Row(JsonElement library, string list, string deckId)
        => library.GetProperty(list).EnumerateArray().Single(r => r.GetProperty("id").GetString() == deckId);

    private static IEnumerable<string?> FolderIds(JsonElement library)
        => library.GetProperty("folders").EnumerateArray().Select(f => f.GetProperty("id").GetString());

    private static async Task<string> CreateDeckAsync(HttpClient client, string title)
    {
        var response = await client.PostAsJsonAsync("/api/decks", new { title });
        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetString()!;
    }

    // Shares the deck by name with exactly these people; with none, only the owner keeps it.
    private static async Task ShareAsync(HttpClient owner, string deckId, params TestUser[] people)
    {
        var response = await owner.PutAsJsonAsync($"/api/decks/{deckId}/sharing", new { level = "named", viewers = people.Select(p => p.Email).ToArray() });
        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
    }

    private static async Task<JsonElement> LibraryAsync(HttpClient client)
    {
        var response = await client.GetAsync("/api/decks");
        var body = await response.Content.ReadAsStringAsync();
        response.StatusCode.ShouldBe(HttpStatusCode.OK, body);
        using var document = JsonDocument.Parse(body);
        return document.RootElement.Clone();
    }

    private async Task WriteAsync(Func<AppDbContext, Task<int>> write)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        (await write(scope.ServiceProvider.GetRequiredService<AppDbContext>())).ShouldBe(1);
    }
}
