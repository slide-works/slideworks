using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Decks.Families;
using SlideWorks.WebApi.Features.Decks.Folders;
using SlideWorks.WebApi.Features.Sharing.Limits;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Presenting;
using SlideWorks.WebApi.Tests.Slides;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Decks;

// PUT /api/decks/{id}/parent (C5): who may move a deck where, what each refusal says, and what a move leaves alone.
[TestFixture]
public class MoveDeckTests : ApiTestFixture
{
    private const string NOT_FOUND = "Deck not found";

    private HttpClient _alex = null!;
    private HttpClient _mira = null!;

    protected override Dictionary<string, string?> ExtraConfig
        => new() { [SharingLimits.NEW_PER_HOUR_KEY] = "10000", [SharingLimits.NEW_PER_DAY_KEY] = "10000" };

    [OneTimeSetUp]
    public void Clients()
    {
        _alex = ClientFor(TestUser.Alex);
        _mira = ClientFor(TestUser.Mira);
    }

    [OneTimeTearDown]
    public void DisposeClients()
    {
        _alex.Dispose();
        _mira.Dispose();
    }

    [Test]
    public async Task Move_WhenPutInAParent_ShouldFollowItAndKeepItsUpdatedTime()
    {
        var parent = await DeckAsync(TestUser.Sam);
        var deck = await DeckAsync(TestUser.Sam);
        var before = await RowAsync(Client, deck);
        Clock.Advance(TimeSpan.FromDays(1));

        var moved = await MovedAsync(Client, deck, parent, null, null);

        moved.GetProperty("parentId").GetString().ShouldBe(parent);
        moved.GetProperty("newAccess").ValueKind.ShouldBe(JsonValueKind.Null);
        var after = await RowAsync(Client, deck);
        after.GetProperty("parentId").GetString().ShouldBe(parent);
        after.GetProperty("updatedAt").GetString().ShouldBe(before.GetProperty("updatedAt").GetString());
    }

    [Test]
    public async Task Move_WhenPutInAndTakenOut_ShouldLeaveTheActivityAndTheLastChangeAsTheyWere()
    {
        var parent = await SharedParentAsync(TestUser.Sam, (TestUser.Alex, "read"));
        var deck = await DeckAsync(TestUser.Sam);
        Clock.Advance(TimeSpan.FromDays(1));
        var activity = await DeckSeed.ActivityAsync(Client, deck);
        var revision = await RevisionAsync(Client, deck);
        var row = await RowAsync(Client, deck);
        var parentRow = await RowAsync(Client, parent);
        activity.ShouldNotBeEmpty();

        await MovedAsync(Client, deck, parent, null, null);
        await MovedAsync(Client, deck, null, null, parent);

        (await DeckSeed.ActivityAsync(Client, deck)).Select(a => a.GetRawText()).ShouldBe(activity.Select(a => a.GetRawText()));
        (await RevisionAsync(Client, deck)).ShouldBe(revision);
        var after = await RowAsync(Client, deck);
        after.GetProperty("updatedAt").GetString().ShouldBe(row.GetProperty("updatedAt").GetString());
        after.GetProperty("lastChange").GetRawText().ShouldBe(row.GetProperty("lastChange").GetRawText());
        (await RowAsync(Client, parent)).GetProperty("updatedAt").GetString().ShouldBe(parentRow.GetProperty("updatedAt").GetString());
    }

    [TestCase("named", "read", 1)]
    [TestCase("named", "write", 1)]
    [TestCase("link", null, 0)]
    public async Task Move_WhenTheParentIsShared_ShouldSayWhoCanNowOpenIt(string level, string? access, int viewers)
    {
        (TestUser, string)[] people = access is null ? [] : [(TestUser.Alex, access)];
        var parent = await SharedParentAsync(TestUser.Sam, level, people);
        var deck = await DeckAsync(TestUser.Sam);
        (await StatusAsync(_alex, deck)).ShouldBe(HttpStatusCode.NotFound);

        var newAccess = (await MovedAsync(Client, deck, parent, null, null)).GetProperty("newAccess");

        newAccess.GetProperty("level").GetString().ShouldBe(level);
        newAccess.GetProperty("viewerCount").GetInt32().ShouldBe(viewers);
        newAccess.GetProperty("teamCount").GetInt32().ShouldBe(0);
        (await StatusAsync(_alex, deck)).ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task Move_WhenTheParentOpensItToNobodyNew_ShouldSayNothingOfNewAccess()
    {
        var parent = await SharedParentAsync(TestUser.Sam, (TestUser.Alex, "read"));
        var deck = await DeckAsync(TestUser.Sam);
        await ShareAsync(Client, deck, "named", (TestUser.Alex, "read"));

        var moved = await MovedAsync(Client, deck, parent, null, null);

        moved.GetProperty("parentId").GetString().ShouldBe(parent);
        moved.GetProperty("newAccess").ValueKind.ShouldBe(JsonValueKind.Null);
    }

    [Test]
    public async Task Move_WhenUndone_ShouldPutBackTheFolderAndEndTheAccess()
    {
        var parent = await SharedParentAsync(TestUser.Sam, (TestUser.Alex, "read"));
        var deck = await DeckAsync(TestUser.Sam);
        var folder = await FamilySeed.FolderAsync(Factory, TestUser.Sam, $"Talks {deck}");
        await FamilySeed.PlaceAsync(Factory, TestUser.Sam, deck, folder, pinned: true);
        var moved = await MovedAsync(Client, deck, parent, null, null);
        moved.GetProperty("previousFolderId").GetString().ShouldBe(folder);
        moved.GetProperty("previousParentId").ValueKind.ShouldBe(JsonValueKind.Null);
        (await StatusAsync(_alex, deck)).ShouldBe(HttpStatusCode.OK);

        await MovedAsync(Client, deck, null, folder, parent);

        var row = await RowAsync(Client, deck);
        row.GetProperty("parentId").ValueKind.ShouldBe(JsonValueKind.Null);
        row.GetProperty("folderId").GetString().ShouldBe(folder);
        row.GetProperty("pinned").GetBoolean().ShouldBeTrue();
        (await StatusAsync(_alex, deck)).ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Move_WhenFromOneSharedParentToAnother_ShouldSwapWhoCanOpenItAndTellAllThree()
    {
        var first = await SharedParentAsync(TestUser.Sam, (TestUser.Alex, "read"));
        var second = await SharedParentAsync(TestUser.Sam, (TestUser.Mira, "read"));
        var deck = await DeckAsync(TestUser.Sam);
        await MovedAsync(Client, deck, first, null, null);
        using var forDeck = Events(deck);
        using var forFirst = Events(first);
        using var forSecond = Events(second);

        var moved = await MovedAsync(Client, deck, second, null, first);

        moved.GetProperty("previousParentId").GetString().ShouldBe(first);
        moved.GetProperty("newAccess").GetProperty("viewerCount").GetInt32().ShouldBe(1);
        (await StatusAsync(_alex, deck)).ShouldBe(HttpStatusCode.NotFound);
        (await StatusAsync(_mira, deck)).ShouldBe(HttpStatusCode.OK);
        foreach (var events in new[] { forDeck, forFirst, forSecond })
        {
            (await events.BeforeMarkerAsync()).ShouldHaveSingleItem().ShouldBeOfType<DeckChanged>();
        }
    }

    [Test]
    public async Task Move_WhenItIsTheParentItIsAlreadyIn_ShouldAnswerAndTellNobody()
    {
        var parent = await DeckAsync(TestUser.Sam);
        var deck = await DeckAsync(TestUser.Sam);
        await MovedAsync(Client, deck, parent, null, null);
        using var forDeck = Events(deck);
        using var forParent = Events(parent);

        var moved = await MovedAsync(Client, deck, parent, "fld_unknown00000", parent);

        moved.GetProperty("parentId").GetString().ShouldBe(parent);
        moved.GetProperty("newAccess").ValueKind.ShouldBe(JsonValueKind.Null);
        (await forDeck.BeforeMarkerAsync()).ShouldBeEmpty();
        (await forParent.BeforeMarkerAsync()).ShouldBeEmpty();
    }

    [TestCase("unknown deck", HttpStatusCode.NotFound, NOT_FOUND)]
    [TestCase("deleted deck", HttpStatusCode.NotFound, NOT_FOUND)]
    [TestCase("unknown parent", HttpStatusCode.NotFound, NOT_FOUND)]
    [TestCase("deleted parent", HttpStatusCode.NotFound, NOT_FOUND)]
    [TestCase("moved since", HttpStatusCode.Conflict, DeckFamilies.MOVED)]
    [TestCase("itself", HttpStatusCode.BadRequest, DeckFamilies.INSIDE_ITSELF)]
    [TestCase("holds decks", HttpStatusCode.Conflict, DeckFamilies.HOLDS_DECKS)]
    [TestCase("nested", HttpStatusCode.Conflict, "\"Middle\" is already inside another deck. Groups go one level deep.")]
    [TestCase("unknown folder", HttpStatusCode.NotFound, DeckFolders.NOT_FOUND)]
    [TestCase("another person's folder", HttpStatusCode.NotFound, DeckFolders.NOT_FOUND)]
    // Each of these breaks two rules, and the earlier one in C5's order answers.
    [TestCase("unknown parent and moved since", HttpStatusCode.NotFound, NOT_FOUND)]
    [TestCase("moved since and itself", HttpStatusCode.Conflict, DeckFamilies.MOVED)]
    [TestCase("itself and holds decks", HttpStatusCode.BadRequest, DeckFamilies.INSIDE_ITSELF)]
    [TestCase("holds decks and nested", HttpStatusCode.Conflict, DeckFamilies.HOLDS_DECKS)]
    public async Task Move_WhenRefused_ShouldChangeNothing(string refusal, HttpStatusCode status, string message)
    {
        var home = await DeckAsync(TestUser.Sam);
        var deck = await DeckAsync(TestUser.Sam);
        var other = await DeckAsync(TestUser.Sam);
        await MovedAsync(Client, deck, home, null, null);
        string moving = deck;
        string? parentId = other;
        string? from = home;
        string? folderId = null;
        switch (refusal)
        {
            case "unknown deck":
                moving = "unknown00000";
                break;
            case "deleted deck":
                await DeleteAsync(Client, deck);
                break;
            case "unknown parent":
                parentId = "unknown00000";
                break;
            case "deleted parent":
                await DeleteAsync(Client, other);
                break;
            case "moved since":
                from = null;
                break;
            case "itself":
                parentId = deck;
                break;
            case "holds decks":
                (moving, from) = (home, null);
                break;
            case "nested":
                parentId = await MiddleAsync();
                break;
            case "unknown folder":
                (parentId, folderId) = (null, "fld_unknown00000");
                break;
            case "another person's folder":
                (parentId, folderId) = (null, await FamilySeed.FolderAsync(Factory, await SignedInAsync(TestUser.Alex), $"Theirs {deck}"));
                break;
            case "unknown parent and moved since":
                (parentId, from) = ("unknown00000", null);
                break;
            case "moved since and itself":
                (parentId, from) = (deck, null);
                break;
            case "itself and holds decks":
                (moving, parentId, from) = (home, home, null);
                break;
            case "holds decks and nested":
                (moving, parentId, from) = (home, await MiddleAsync(), null);
                break;
            default:
                throw new ArgumentOutOfRangeException(nameof(refusal), refusal, null);
        }
        var before = await StoredAsync(deck, home);
        using var events = Events(deck);
        using var homeEvents = Events(home);

        using var response = await MoveAsync(Client, moving, parentId, folderId, from);

        await RefusedAsync(response, status, message);
        (await StoredAsync(deck, home)).ShouldBe(before);
        (await events.BeforeMarkerAsync()).ShouldBeEmpty();
        (await homeEvents.BeforeMarkerAsync()).ShouldBeEmpty();
    }

    [Test]
    public async Task Move_WhenTheDeckIsSomeoneElses_ShouldSayDeckNotFound()
    {
        var parent = await DeckAsync(TestUser.Sam);
        var deck = await DeckAsync(TestUser.Alex);
        await ShareAsync(_alex, deck, "named", (TestUser.Sam, "write"));

        using var putIn = await MoveAsync(Client, deck, parent, null, null);
        using var takenOut = await MoveAsync(Client, deck, null, null, null);

        await RefusedAsync(putIn, HttpStatusCode.NotFound, NOT_FOUND);
        await RefusedAsync(takenOut, HttpStatusCode.NotFound, NOT_FOUND);
        (await StoredAsync(deck)).ShouldBe("parent= placements=");
    }

    [Test]
    public async Task Move_WhenICantEditTheParent_ShouldSayDeckNotFound()
    {
        var parent = await DeckAsync(TestUser.Alex);
        await ShareAsync(_alex, parent, "named", (TestUser.Sam, "read"));
        var deck = await DeckAsync(TestUser.Sam);
        var before = await StoredAsync(deck);

        using var response = await MoveAsync(Client, deck, parent, null, null);

        await RefusedAsync(response, HttpStatusCode.NotFound, NOT_FOUND);
        (await StoredAsync(deck)).ShouldBe(before);
    }

    [Test]
    public async Task Move_WhenAnEditorOfTheParentPutsTheirOwnDeckIn_ShouldLetTheParentsOwnerEditItAndCountThem()
    {
        var parent = await DeckAsync(TestUser.Alex);
        await ShareAsync(_alex, parent, "named", (TestUser.Sam, "write"));
        var deck = await DeckAsync(TestUser.Sam);
        (await StatusAsync(_alex, deck)).ShouldBe(HttpStatusCode.NotFound);

        var moved = await MovedAsync(Client, deck, parent, null, null);

        var newAccess = moved.GetProperty("newAccess");
        newAccess.GetProperty("level").GetString().ShouldBe("named");
        newAccess.GetProperty("viewerCount").GetInt32().ShouldBe(1);
        await using var alex = await McpTestClient.ConnectAsAsync(Factory, TestUser.Alex);
        (await alex.CallToolAsync("set_title", new { deck, title = "Edited by the parent's owner" })).IsError.ShouldBeFalse();
    }

    [Test]
    public async Task Move_WhenTheParentsOwnerTakesOutAnothersDeck_ShouldWriteNoPlacementAndOfferNoUndo()
    {
        var (parent, deck) = await OthersDeckInsideAsync();
        using var events = Events(deck);

        var moved = await MovedAsync(_alex, deck, null, "fld_ignored00000", parent);

        moved.GetProperty("parentId").ValueKind.ShouldBe(JsonValueKind.Null);
        moved.GetProperty("previousParentId").ValueKind.ShouldBe(JsonValueKind.Null);
        (await StoredAsync(deck)).ShouldBe("parent= placements=");
        (await StatusAsync(_alex, deck)).ShouldBe(HttpStatusCode.NotFound);
        (await events.BeforeMarkerAsync()).ShouldHaveSingleItem();
    }

    [TestCase(false)]
    [TestCase(true)]
    public async Task Move_WhenTheParentsOwnerTakesOutADeckTheyCanStillOpen_ShouldFileItInTheirFolder(bool byTool)
    {
        var (parent, deck) = await OthersDeckInsideAsync();
        await ShareAsync(Client, deck, "named", (TestUser.Alex, "read"));
        var folder = await FamilySeed.FolderAsync(Factory, TestUser.Alex, $"Alex keeps {deck}");

        if (byTool)
        {
            // set_parent takes no folder: the one given is where the family is for the caller.
            await FamilySeed.PlaceAsync(Factory, TestUser.Alex, parent, folder);
            await using var alex = await McpTestClient.ConnectAsAsync(Factory, TestUser.Alex);
            await SlideCalls.OkAsync(alex, "set_parent", new { deck, parent = "none" });
        }
        else
        {
            await MovedAsync(_alex, deck, null, folder, parent);
        }

        (await StoredAsync(deck)).ShouldBe($"parent= placements={folder}");
    }

    [Test]
    public async Task Move_WhenAnotherEditorTakesADeckOut_ShouldSayDeckNotFound()
    {
        var (parent, deck) = await OthersDeckInsideAsync();
        await ShareAsync(_alex, parent, "named", (TestUser.Sam, "write"), (TestUser.Mira, "write"));
        (await StatusAsync(_mira, deck)).ShouldBe(HttpStatusCode.OK);
        var before = await StoredAsync(deck);

        using var response = await MoveAsync(_mira, deck, null, null, parent);

        await RefusedAsync(response, HttpStatusCode.NotFound, NOT_FOUND);
        (await StoredAsync(deck)).ShouldBe(before);
    }

    [TestCase("private")]
    [TestCase("read")]
    public async Task Move_WhenOutOfAParentTheOwnerCantPutItBackIn_ShouldUndoByTakingItOutAgain(string nowSees)
    {
        var (parent, deck) = await OthersDeckInsideAsync();
        await ShareAsync(_alex, parent, nowSees == "private" ? "private" : "named", (TestUser.Sam, "read"));
        var next = await SharedParentAsync(TestUser.Sam, (TestUser.Mira, "read"));
        var folder = await FamilySeed.FolderAsync(Factory, TestUser.Sam, $"Kept {deck}");
        await FamilySeed.PlaceAsync(Factory, TestUser.Sam, deck, folder);

        var moved = await MovedAsync(Client, deck, next, null, parent);

        moved.GetProperty("previousParentId").ValueKind.ShouldBe(JsonValueKind.Null);
        moved.GetProperty("previousFolderId").GetString().ShouldBe(folder);
        moved.GetRawText().ShouldNotContain(parent);
        (await StatusAsync(_mira, deck)).ShouldBe(HttpStatusCode.OK);
        await MovedAsync(Client, deck, null, folder, next);
        (await StatusAsync(_mira, deck)).ShouldBe(HttpStatusCode.NotFound);
        (await StoredAsync(deck)).ShouldBe($"parent= placements={folder}");
    }

    [Test]
    public async Task Move_WhenTheOwnerTakesItOutOfAHiddenParent_ShouldFileItAndEndThatAccess()
    {
        var (parent, deck) = await OthersDeckInsideAsync();
        await ShareAsync(_alex, parent, "private");
        (await RowAsync(Client, deck)).GetProperty("parentId").ValueKind.ShouldBe(JsonValueKind.Null);
        var folder = await FamilySeed.FolderAsync(Factory, TestUser.Sam, $"Back {deck}");

        var moved = await MovedAsync(Client, deck, null, folder, parent);

        moved.GetProperty("previousParentId").ValueKind.ShouldBe(JsonValueKind.Null);
        (await StoredAsync(deck)).ShouldBe($"parent= placements={folder}");
        (await StatusAsync(_alex, deck)).ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Move_WhenTheNewParentIsInsideADeckTheCallerCantSee_ShouldGiveNoReasonAndNameNothingAbove()
    {
        var top = await DeckAsync(TestUser.Alex, "Quarterly secrets");
        var inner = await DeckAsync(TestUser.Alex, "Inner talk");
        await MovedAsync(_alex, inner, top, null, null);
        await ShareAsync(_alex, inner, "named", (TestUser.Mira, "write"));
        var deck = await DeckAsync(TestUser.Mira);

        using var response = await MoveAsync(_mira, deck, inner, null, null);

        await RefusedAsync(response, HttpStatusCode.Conflict, "You can't put a deck inside \"Inner talk\".");
        var body = await response.Content.ReadAsStringAsync();
        body.ShouldContain("Inner talk");
        body.ShouldNotContain(top);
        body.ShouldNotContain("Quarterly secrets");
        (await StoredAsync(deck)).ShouldBe("parent= placements=");
    }

    [Test]
    public async Task Move_WhenTheCallerHasTheDeckAboveInTheirLibrary_ShouldSayWhy()
    {
        var top = await DeckAsync(TestUser.Alex);
        var inner = await DeckAsync(TestUser.Alex, "Inner talk");
        await MovedAsync(_alex, inner, top, null, null);
        await ShareAsync(_alex, top, "named", (TestUser.Mira, "write"));
        var deck = await DeckAsync(TestUser.Mira);

        using var response = await MoveAsync(_mira, deck, inner, null, null);

        await RefusedAsync(response, HttpStatusCode.Conflict, DeckFamilies.AlreadyInside("Inner talk"));
        (await StoredAsync(deck)).ShouldBe("parent= placements=");
    }

    [Test]
    public async Task Move_WhenUndoneAfterAnotherTabMovedTheDeck_ShouldRefuseAndWriteNothing()
    {
        var first = await DeckAsync(TestUser.Sam);
        var second = await DeckAsync(TestUser.Sam);
        var deck = await DeckAsync(TestUser.Sam);
        await MovedAsync(Client, deck, first, null, null);
        await MovedAsync(Client, deck, second, null, first);
        var before = await StoredAsync(deck);

        using var undo = await MoveAsync(Client, deck, null, null, first);

        await RefusedAsync(undo, HttpStatusCode.Conflict, DeckFamilies.MOVED);
        (await StoredAsync(deck)).ShouldBe(before);
    }

    [Test]
    public async Task Move_WhenTheFolderIsDeletedWhileTheMoveIsOut_ShouldNameNoDeadFolderAndRefuseToUseIt()
    {
        var parent = await DeckAsync(TestUser.Sam);
        var deck = await DeckAsync(TestUser.Sam);
        var folder = await FamilySeed.FolderAsync(Factory, TestUser.Sam, $"Gone {deck}");
        await FamilySeed.PlaceAsync(Factory, TestUser.Sam, deck, folder);
        var moved = await MovedAsync(Client, deck, parent, null, null);
        moved.GetProperty("previousFolderId").GetString().ShouldBe(folder);
        await DeleteFolderAsync(folder);

        using var undo = await MoveAsync(Client, deck, null, folder, parent);

        await RefusedAsync(undo, HttpStatusCode.NotFound, DeckFolders.NOT_FOUND);
        (await StoredAsync(deck)).ShouldBe($"parent={parent} placements={folder}");
        var takenOut = await MovedAsync(Client, deck, null, null, parent);
        takenOut.GetProperty("previousFolderId").ValueKind.ShouldBe(JsonValueKind.Null);
    }

    [Test]
    public async Task Move_WhenTheParentGoesToTrashWhileTheMoveIsOut_ShouldRefuseTheUndoBackIntoIt()
    {
        var parent = await DeckAsync(TestUser.Sam);
        var deck = await DeckAsync(TestUser.Sam);
        await MovedAsync(Client, deck, parent, null, null);
        await MovedAsync(Client, deck, null, null, parent);
        await DeleteAsync(Client, parent);
        var before = await StoredAsync(deck);

        using var undo = await MoveAsync(Client, deck, parent, null, null);

        await RefusedAsync(undo, HttpStatusCode.NotFound, NOT_FOUND);
        (await StoredAsync(deck)).ShouldBe(before);
    }

    [Test]
    public async Task Move_WhenTheDeckIsBeingPresented_ShouldBeAllowed()
    {
        var parent = await DeckAsync(TestUser.Sam);
        var deck = await DeckAsync(TestUser.Sam);
        await using var presenter = await PresentationStates.ConnectAsync(Factory, TestUser.Sam);
        await presenter.JoinAsync(deck, "k-presenting");

        var moved = await MovedAsync(Client, deck, parent, null, null);

        moved.GetProperty("parentId").GetString().ShouldBe(parent);
    }

    // A deck of Sam's inside a parent of Alex's that Sam can edit.
    private async Task<(string Parent, string Deck)> OthersDeckInsideAsync()
    {
        var parent = await DeckAsync(TestUser.Alex);
        await ShareAsync(_alex, parent, "named", (TestUser.Sam, "write"));
        var deck = await DeckAsync(TestUser.Sam);
        await MovedAsync(Client, deck, parent, null, null);
        return (parent, deck);
    }

    // A deck of Sam's called "Middle" that is itself inside one.
    private async Task<string> MiddleAsync()
    {
        var top = await DeckAsync(TestUser.Sam);
        var middle = await DeckAsync(TestUser.Sam, "Middle");
        await MovedAsync(Client, middle, top, null, null);
        return middle;
    }

    private async Task<string> DeckAsync(TestUser owner, string title = "Ship smaller")
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, owner);
        return await DeckSeed.CreateDeckAsync(agent, title);
    }

    private async Task<string> SharedParentAsync(TestUser owner, params (TestUser, string)[] people)
        => await SharedParentAsync(owner, "named", people);

    private async Task<string> SharedParentAsync(TestUser owner, string level, (TestUser, string)[] people)
    {
        var parent = await DeckAsync(owner);
        using var client = ClientFor(owner);
        await ShareAsync(client, parent, level, people);
        return parent;
    }

    private async Task<TestUser> SignedInAsync(TestUser user)
    {
        using var client = ClientFor(user);
        using var response = await client.GetAsync("/api/decks");
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        return user;
    }

    private DeckEventsUntilMarker Events(string deck)
        => DeckEventsUntilMarker.Subscribe(Factory.Services.GetRequiredService<IDeckEvents>(), deck);

    private async Task DeleteFolderAsync(string folder)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        (await db.DeckFolders.SingleAsync(f => f.Id == folder)).DeletedAt = Clock.GetUtcNow();
        await db.SaveChangesAsync();
    }

    // The decks' stored parents and placement folders, read straight from the database: the library doesn't yet show a
    // parent owned by someone else.
    private async Task<string> StoredAsync(params string[] decks)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var lines = new List<string>();
        foreach (var id in decks)
        {
            var parent = await db.Decks.IgnoreQueryFilters().Where(d => d.Id == id).Select(d => d.ParentId).SingleAsync();
            var folders = await db.DeckPlacements.Where(p => p.DeckId == id).Select(p => p.FolderId).ToListAsync();
            lines.Add($"parent={parent} placements={string.Join(",", folders.Order(StringComparer.Ordinal))}");
        }
        return string.Join("; ", lines);
    }

    public static async Task ShareAsync(HttpClient owner, string deck, string level, params (TestUser Person, string Access)[] people)
    {
        using var response = await owner.PutAsJsonAsync($"/api/decks/{deck}/sharing",
            new { level, people = people.Select(p => new { email = p.Person.Email, access = p.Access }) });
        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
    }

    public static Task<HttpResponseMessage> MoveAsync(HttpClient client, string deck, string? parentId, string? folderId, string? fromParentId)
        => client.PutAsJsonAsync($"/api/decks/{deck}/parent", new { parentId, folderId, fromParentId });

    private static async Task<JsonElement> MovedAsync(HttpClient client, string deck, string? parentId, string? folderId, string? fromParentId)
    {
        using var response = await MoveAsync(client, deck, parentId, folderId, fromParentId);
        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    public static async Task RefusedAsync(HttpResponseMessage response, HttpStatusCode status, string message)
    {
        response.StatusCode.ShouldBe(status, await response.Content.ReadAsStringAsync());
        (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("error").GetString().ShouldBe(message);
    }

    private static async Task DeleteAsync(HttpClient owner, string deck)
    {
        using var request = new HttpRequestMessage(HttpMethod.Delete, $"/api/decks/{deck}") { Content = JsonContent.Create(new { confirmed = true }) };
        using var response = await owner.SendAsync(request);
        response.StatusCode.ShouldBe(HttpStatusCode.NoContent, await response.Content.ReadAsStringAsync());
    }

    // Whether this person can open the deck, as the player answers it.
    private static async Task<HttpStatusCode> StatusAsync(HttpClient client, string deck)
    {
        using var response = await client.GetAsync($"/api/play/{deck}");
        return response.StatusCode;
    }

    private static async Task<long> RevisionAsync(HttpClient client, string deck)
        => (await client.GetFromJsonAsync<JsonElement>($"/api/decks/{deck}")).GetProperty("revision").GetInt64();

    private static async Task<JsonElement> RowAsync(HttpClient client, string deck)
        => (await client.GetFromJsonAsync<JsonElement>("/api/decks")).GetProperty("decks").EnumerateArray()
            .Single(row => row.GetProperty("id").GetString() == deck);
}
