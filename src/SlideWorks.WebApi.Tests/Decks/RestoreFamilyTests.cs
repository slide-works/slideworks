using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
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
