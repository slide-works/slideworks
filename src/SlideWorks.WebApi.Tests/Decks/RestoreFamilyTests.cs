using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Sharing;
using SlideWorks.WebApi.Tests.Support;
using static SlideWorks.WebApi.Tests.Decks.DeleteFamilyTests;

namespace SlideWorks.WebApi.Tests.Decks;

// Trash and restore of a parent and its decks (SW-1922 C6).
[TestFixture]
[CancelAfter(60000)]
public class RestoreFamilyTests : ApiTestFixture
{
    [Test]
    public async Task Trash_WhenAFamilyWasDeleted_ShouldListItOnce()
    {
        var sam = TestUser.NewApproved();
        using var owner = ClientFor(sam);
        using var other = ClientFor(TestUser.NewApproved());
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, sam);
        var parent = await SharingApi.CreateDeckAsync(owner, "Series");
        var older = await InsideAsync(Factory, owner, parent, "Part one");
        Clock.Advance(TimeSpan.FromMinutes(1));
        var newer = await InsideAsync(Factory, owner, parent, "Part two");
        await InsideAsync(Factory, other, parent, "Alex's part");
        Clock.Advance(TimeSpan.FromMinutes(1));
        using var deleted = await DeleteAsync(owner, parent, older, newer);
        deleted.StatusCode.ShouldBe(HttpStatusCode.NoContent);

        var trash = await owner.GetFromJsonAsync<JsonElement>("/api/decks/trash");
        var tool = await CallAsync(agent, "list_deleted_decks", new { });

        var row = trash.GetProperty("decks").EnumerateArray().ShouldHaveSingleItem();
        row.GetProperty("id").GetString().ShouldBe(parent);
        row.GetProperty("decksInside").EnumerateArray().Select(t => t.GetString()).ShouldBe(["Part two", "Part one"]);
        tool.GetProperty("structuredContent").GetRawText().ShouldBe(trash.GetRawText());
    }

    [TestCase(false)]
    [TestCase(true)]
    public async Task Restore_WhenAParentReturns_ShouldBringBackOnlyTheDecksThatWentWithIt(bool mcp)
    {
        var sam = TestUser.NewApproved();
        using var owner = ClientFor(sam);
        using var other = ClientFor(TestUser.NewApproved());
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, sam);
        var parent = await SharingApi.CreateDeckAsync(owner, "Series");
        var alone = await InsideAsync(Factory, owner, parent, "Deleted first");
        var with = await InsideAsync(Factory, owner, parent, "Went with it");
        var theirs = await InsideAsync(Factory, other, parent, "Alex's part");
        using var first = await DeleteAsync(owner, alone);
        first.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        using var second = await DeleteAsync(owner, parent, with);
        second.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        using var events = Listen(Factory, with);

        if (mcp)
        {
            var result = await CallAsync(agent, "restore_deck", new { deck = parent, confirmed = true });
            result.GetProperty("structuredContent").GetRawText().ShouldBe("""{"restored":true,"decks_inside":1}""");
        }
        else
        {
            using var response = await RestoreAsync(owner, parent);
            response.StatusCode.ShouldBe(HttpStatusCode.NoContent, await response.Content.ReadAsStringAsync());
        }

        (await events.BeforeMarkerAsync()).ShouldHaveSingleItem().ShouldBeOfType<DeckChanged>().DeckId.ShouldBe(with);
        var rows = await RowsAsync(Factory, parent, alone, with, theirs);
        rows[parent].DeletedAt.ShouldBeNull();
        rows[with].DeletedAt.ShouldBeNull();
        rows[with].DeletedWithId.ShouldBeNull();
        rows[with].ParentId.ShouldBe(parent);
        rows[alone].DeletedAt.ShouldNotBeNull();
        rows[theirs].ParentId.ShouldBeNull();
        (await DeckSeed.ActivityAsync(owner, with))[0].GetProperty("summary").GetString().ShouldBe("restored the deck");
    }

    [Test]
    public async Task Restore_WhenTheDeckWentWithItsParent_ShouldRefuseAndNameTheParent()
    {
        var sam = TestUser.NewApproved();
        using var owner = ClientFor(sam);
        using var other = ClientFor(TestUser.NewApproved());
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, sam);
        var parent = await SharingApi.CreateDeckAsync(owner, "Series");
        var inside = await InsideAsync(Factory, owner, parent, "Part one");
        using var deleted = await DeleteAsync(owner, parent, inside);
        deleted.StatusCode.ShouldBe(HttpStatusCode.NoContent);

        using var response = await RestoreAsync(owner, inside);
        var tool = await CallAsync(agent, "restore_deck", new { deck = inside, confirmed = true });
        using var stranger = await RestoreAsync(other, inside);

        const string refusal = "This deck went to Trash with \"Series\". Restore that deck to bring it back.";
        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("error").GetString().ShouldBe(refusal);
        McpWire.TextOf(tool).ShouldBe(refusal);
        stranger.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await stranger.Content.ReadAsStringAsync()).ShouldNotContain("Series");
        (await RowsAsync(Factory, inside))[inside].DeletedAt.ShouldNotBeNull();
    }

    [TestCase("live", true)]
    [TestCase("in trash", false)]
    [TestCase("inside another", false)]
    public async Task Restore_WhenDeletedAlone_ShouldGoBackInsideItsParent(string parentNow, bool inside)
    {
        using var owner = ClientFor(TestUser.NewApproved());
        var parent = await SharingApi.CreateDeckAsync(owner, "Series");
        var deck = await InsideAsync(Factory, owner, parent, "Part one");
        using var deleted = await DeleteAsync(owner, deck);
        deleted.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        if (parentNow == "in trash")
        {
            using var parentDeleted = await DeleteAsync(owner, parent);
            parentDeleted.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        }
        else if (parentNow == "inside another")
        {
            await FamilySeed.PutInsideAsync(Factory, parent, await SharingApi.CreateDeckAsync(owner, "Above"));
        }
        using var events = Listen(Factory, parent);

        using var response = await RestoreAsync(owner, deck);

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent, await response.Content.ReadAsStringAsync());
        (await RowsAsync(Factory, deck))[deck].ParentId.ShouldBe(inside ? parent : null);
        (await events.BeforeMarkerAsync()).Count.ShouldBe(inside ? 1 : 0);
    }

    [TestCase("write", true)]
    [TestCase("read", false)]
    public async Task Restore_WhenTheParentIsSomeoneElses_ShouldGoBackOnlyIfICanStillEditIt(string access, bool inside)
    {
        var alex = TestUser.NewApproved();
        using var owner = ClientFor(TestUser.NewApproved());
        using var other = ClientFor(alex);
        var parent = await SharingApi.CreateDeckAsync(owner, "Series");
        await ShareAsync(owner, parent, alex, "write");
        var deck = await InsideAsync(Factory, other, parent, "Alex's part");
        using var deleted = await DeleteAsync(other, deck);
        deleted.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        await ShareAsync(owner, parent, alex, access);

        using var response = await RestoreAsync(other, deck);

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent, await response.Content.ReadAsStringAsync());
        (await RowsAsync(Factory, deck))[deck].ParentId.ShouldBe(inside ? parent : null);
    }

    [Test]
    public async Task Restore_WhenTheFamilyWasShared_ShouldLetPeopleBackInThroughTheParent()
    {
        var alex = TestUser.NewApproved();
        using var owner = ClientFor(TestUser.NewApproved());
        using var viewer = ClientFor(alex);
        var parent = await SharingApi.CreateDeckAsync(owner, "Series");
        await ShareAsync(owner, parent, alex, "read");
        var inside = await InsideAsync(Factory, owner, parent, "Part one");
        (await PlayAsync(viewer, inside)).ShouldBe(HttpStatusCode.OK);
        using var deleted = await DeleteAsync(owner, parent, inside);
        deleted.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await PlayAsync(viewer, inside)).ShouldBe(HttpStatusCode.NotFound);

        using var response = await RestoreAsync(owner, parent);

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent, await response.Content.ReadAsStringAsync());
        (await PlayAsync(viewer, inside)).ShouldBe(HttpStatusCode.OK);
    }

    // The next three start from what a server without families leaves behind: during an upgrade, or after a rollback and a
    // second upgrade, it writes DeletedAt alone and knows nothing of ParentId or DeletedWithId.
    [Test]
    public async Task Restore_WhenAnOldServerRestoredOnlyTheParent_ShouldListAndRestoreTheDeckInside()
    {
        using var owner = ClientFor(TestUser.NewApproved());
        var parent = await SharingApi.CreateDeckAsync(owner, "Series");
        var inside = await InsideAsync(Factory, owner, parent, "Part one");
        using var deleted = await DeleteAsync(owner, parent, inside);
        deleted.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        await OldServerWritesAsync(parent, deletedAt: null);

        var trash = await TrashIdsAsync(owner);
        using var response = await RestoreAsync(owner, inside);

        trash.ShouldBe([inside]);
        response.StatusCode.ShouldBe(HttpStatusCode.NoContent, await response.Content.ReadAsStringAsync());
        var row = (await RowsAsync(Factory, inside))[inside];
        row.DeletedAt.ShouldBeNull();
        row.DeletedWithId.ShouldBeNull();
        row.ParentId.ShouldBe(parent);
    }

    [Test]
    public async Task Delete_WhenAnOldServerRestoredADeckThatWentWithItsParent_ShouldDeleteItAloneAsItsOwnRow()
    {
        using var owner = ClientFor(TestUser.NewApproved());
        var parent = await SharingApi.CreateDeckAsync(owner, "Series");
        var inside = await InsideAsync(Factory, owner, parent, "Part one");
        using var deleted = await DeleteAsync(owner, parent, inside);
        deleted.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        await OldServerWritesAsync(inside, deletedAt: null);

        using var alone = await DeleteAsync(owner, inside);

        alone.StatusCode.ShouldBe(HttpStatusCode.NoContent, await alone.Content.ReadAsStringAsync());
        (await RowsAsync(Factory, inside))[inside].DeletedWithId.ShouldBeNull();
        (await TrashIdsAsync(owner)).ShouldBe([inside, parent], ignoreOrder: true);
        using var response = await RestoreAsync(owner, inside);
        response.StatusCode.ShouldBe(HttpStatusCode.NoContent, await response.Content.ReadAsStringAsync());
    }

    [Test]
    public async Task Restore_WhenAnOldServerDeletedTheParent_ShouldTakeOutTheLiveDecksStillNamingIt()
    {
        using var owner = ClientFor(TestUser.NewApproved());
        using var other = ClientFor(TestUser.NewApproved());
        var parent = await SharingApi.CreateDeckAsync(owner, "Series");
        var mine = await InsideAsync(Factory, owner, parent, "Part one");
        var theirs = await InsideAsync(Factory, other, parent, "Alex's part");
        await OldServerWritesAsync(parent, Clock.GetUtcNow());
        // With its parent in Trash the deck reads as top level, so another can go inside it.
        var below = await InsideAsync(Factory, owner, mine, "Below part one");
        using var mineEvents = Listen(Factory, mine);
        using var theirEvents = Listen(Factory, theirs);

        using var response = await RestoreAsync(owner, parent);

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent, await response.Content.ReadAsStringAsync());
        var rows = await RowsAsync(Factory, mine, theirs, below);
        rows[mine].ParentId.ShouldBeNull();
        rows[theirs].ParentId.ShouldBeNull();
        rows[below].ParentId.ShouldBe(mine);
        (await mineEvents.BeforeMarkerAsync()).ShouldHaveSingleItem().ShouldBeOfType<DeckChanged>().DeckId.ShouldBe(mine);
        (await theirEvents.BeforeMarkerAsync()).ShouldHaveSingleItem().ShouldBeOfType<DeckChanged>().DeckId.ShouldBe(theirs);
    }

    [Test]
    public async Task Restore_WhenADeckThatWentWithItIsStillNamedByALiveDeck_ShouldTakeThatDeckOut()
    {
        using var owner = ClientFor(TestUser.NewApproved());
        var parent = await SharingApi.CreateDeckAsync(owner, "Series");
        var inside = await InsideAsync(Factory, owner, parent, "Part one");
        using var deleted = await DeleteAsync(owner, parent, inside);
        deleted.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        await OldServerWritesAsync(inside, deletedAt: null);
        var below = await InsideAsync(Factory, owner, inside, "Below part one");
        await OldServerWritesAsync(inside, Clock.GetUtcNow());

        using var response = await RestoreAsync(owner, parent);

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent, await response.Content.ReadAsStringAsync());
        var rows = await RowsAsync(Factory, inside, below);
        rows[inside].ParentId.ShouldBe(parent);
        rows[below].ParentId.ShouldBeNull();
    }

    // In the next three the two versions take turns, so a DeletedWithId from an earlier delete outlives it and its parent is in
    // Trash again for another reason. The clock moves between the steps: only one delete's decks share its time.
    [Test]
    public async Task Restore_WhenTheDeckMovedOnBeforeTheOldServerDeletedIt_ShouldNotBringItBackWithItsOldParent()
    {
        using var owner = ClientFor(TestUser.NewApproved());
        var parent = await SharingApi.CreateDeckAsync(owner, "Series");
        var inside = await InsideAsync(Factory, owner, parent, "Part one");
        var next = await SharingApi.CreateDeckAsync(owner, "Next series");
        using var deleted = await DeleteAsync(owner, parent, inside);
        deleted.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        await OldServerWritesAsync(inside, deletedAt: null);
        await FamilySeed.PutInsideAsync(Factory, inside, next);
        Clock.Advance(TimeSpan.FromMinutes(1));
        await OldServerWritesAsync(inside, Clock.GetUtcNow());
        await FamilySeed.PutInsideAsync(Factory, next, await SharingApi.CreateDeckAsync(owner, "Above"));

        using var response = await RestoreAsync(owner, parent);

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent, await response.Content.ReadAsStringAsync());
        (await RowsAsync(Factory, inside))[inside].DeletedAt.ShouldNotBeNull();
        (await TrashIdsAsync(owner)).ShouldBe([inside]);
    }

    [Test]
    public async Task Restore_WhenTheParentWasDeletedAgainWithoutTheDeck_ShouldLeaveItInTrashInItsOwnRow()
    {
        using var owner = ClientFor(TestUser.NewApproved());
        var parent = await SharingApi.CreateDeckAsync(owner, "Series");
        var inside = await InsideAsync(Factory, owner, parent, "Part one");
        using var deleted = await DeleteAsync(owner, parent, inside);
        deleted.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        await OldServerWritesAsync(parent, deletedAt: null);
        Clock.Advance(TimeSpan.FromMinutes(1));
        using var again = await DeleteAsync(owner, parent);
        again.StatusCode.ShouldBe(HttpStatusCode.NoContent);

        var trash = await TrashIdsAsync(owner);
        using var response = await RestoreAsync(owner, parent);

        trash.ShouldBe([parent, inside]);
        response.StatusCode.ShouldBe(HttpStatusCode.NoContent, await response.Content.ReadAsStringAsync());
        (await RowsAsync(Factory, inside))[inside].DeletedAt.ShouldNotBeNull();
    }

    [Test]
    public async Task Trash_WhenTheOldParentWentWithAnotherFamily_ShouldStillListTheDeck()
    {
        using var owner = ClientFor(TestUser.NewApproved());
        var parent = await SharingApi.CreateDeckAsync(owner, "Series");
        var inside = await InsideAsync(Factory, owner, parent, "Part one");
        using var deleted = await DeleteAsync(owner, parent, inside);
        deleted.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        await OldServerWritesAsync(parent, deletedAt: null);
        var above = await SharingApi.CreateDeckAsync(owner, "Above");
        await FamilySeed.PutInsideAsync(Factory, parent, above);
        Clock.Advance(TimeSpan.FromMinutes(1));
        using var again = await DeleteAsync(owner, above, parent);
        again.StatusCode.ShouldBe(HttpStatusCode.NoContent);

        (await TrashIdsAsync(owner)).ShouldBe([above, inside]);
        using var response = await RestoreAsync(owner, inside);
        response.StatusCode.ShouldBe(HttpStatusCode.NoContent, await response.Content.ReadAsStringAsync());
    }

    // The fixture's clock starts on a whole second; neither database keeps every tick, and the family's times must still match.
    [Test]
    public async Task Restore_WhenTheDeleteTimeHasMoreDigitsThanTheDatabaseKeeps_ShouldStillBringTheFamilyBack()
    {
        using var owner = ClientFor(TestUser.NewApproved());
        var parent = await SharingApi.CreateDeckAsync(owner, "Series");
        var inside = await InsideAsync(Factory, owner, parent, "Part one");
        Clock.Advance(TimeSpan.FromTicks(7_654_321));
        using var deleted = await DeleteAsync(owner, parent, inside);
        deleted.StatusCode.ShouldBe(HttpStatusCode.NoContent);

        var trash = await TrashIdsAsync(owner);
        using var response = await RestoreAsync(owner, parent);

        trash.ShouldBe([parent]);
        response.StatusCode.ShouldBe(HttpStatusCode.NoContent, await response.Content.ReadAsStringAsync());
        (await RowsAsync(Factory, inside))[inside].DeletedAt.ShouldBeNull();
    }

    private async Task OldServerWritesAsync(string deck, DateTimeOffset? deletedAt)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        (await db.Decks.IgnoreQueryFilters().SingleAsync(d => d.Id == deck)).DeletedAt = deletedAt;
        await db.SaveChangesAsync();
    }

    private static async Task<string?[]> TrashIdsAsync(HttpClient client)
        => (await client.GetFromJsonAsync<JsonElement>("/api/decks/trash")).GetProperty("decks").EnumerateArray()
            .Select(row => row.GetProperty("id").GetString())
            .ToArray();

    private static async Task ShareAsync(HttpClient owner, string deck, TestUser person, string access)
    {
        using var response = await SharingApi.PutAsync(owner, deck, new { level = "named", people = new[] { new { email = person.Email, access } } });
        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
    }

    private static Task<HttpResponseMessage> RestoreAsync(HttpClient client, string deck)
        => client.PostAsJsonAsync($"/api/decks/{deck}/restore", new { confirmed = true });

    private Task<JsonElement> CallAsync(McpTestClient agent, string tool, object arguments)
        => McpWire.CallToolAsync(Factory, agent.Tokens.AccessToken, tool, JsonSerializer.Serialize(arguments));
}
