using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Slides;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.ApiOnly;

namespace SlideWorks.WebApi.Tests.Decks;

// SW-1922 C4 over MCP: an agent keeps its presenter's folders and pins, with the routes' refusals. The pages read them back.
[TestFixture]
public class FolderToolsTests : ApiTestFixture
{
    [Test]
    public async Task CreateFolder_WhenCalled_ShouldMakeThePresentersFolder()
    {
        var me = TestUser.NewApproved();
        using var mine = ClientFor(me);
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, me);

        var made = await SlideCalls.OkAsync(agent, "create_folder", new { name = "  Talks " });

        made.GetProperty("name").GetString().ShouldBe("Talks");
        FolderApi.Folders(await FolderApi.LibraryAsync(mine)).ShouldBe([(made.GetProperty("id").GetString()!, "Talks")]);
    }

    [Test]
    public async Task RenameFolder_WhenCalled_ShouldRenameIt()
    {
        var me = TestUser.NewApproved();
        using var mine = ClientFor(me);
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, me);
        var folder = await FolderApi.CreateAsync(mine, "Talks");

        var renamed = await SlideCalls.OkAsync(agent, "rename_folder", new { folder, name = "Old talks" });

        renamed.GetProperty("id").GetString().ShouldBe(folder);
        renamed.GetProperty("name").GetString().ShouldBe("Old talks");
        FolderApi.Folders(await FolderApi.LibraryAsync(mine)).ShouldBe([(folder, "Old talks")]);
    }

    [Test]
    public async Task DeleteFolder_WhenConfirmed_ShouldDeleteItAndOtherwiseKeepIt()
    {
        var me = TestUser.NewApproved();
        using var mine = ClientFor(me);
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, me);
        var folder = await FolderApi.CreateAsync(mine, "Talks");

        (await SlideCalls.ErrorAsync(agent, "delete_folder", new { folder, confirmed = false }))
            .ShouldBe("Confirm deletion of the specific folder before deleting it");
        FolderApi.Folders(await FolderApi.LibraryAsync(mine)).ShouldBe([(folder, "Talks")]);

        var deleted = await SlideCalls.OkAsync(agent, "delete_folder", new { folder, confirmed = true });

        deleted.GetProperty("deleted").GetBoolean().ShouldBeTrue();
        FolderApi.Folders(await FolderApi.LibraryAsync(mine)).ShouldBeEmpty();
    }

    [Test]
    public async Task MoveToFolder_WhenCalled_ShouldFileTheDeckAndNoneShouldTakeItOut()
    {
        var me = TestUser.NewApproved();
        using var mine = ClientFor(me);
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, me);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        var folder = await FolderApi.CreateAsync(mine, "Talks");

        var filed = await SlideCalls.OkAsync(agent, "move_to_folder", new { deck, folder });

        filed.GetProperty("deck").GetString().ShouldBe(deck);
        filed.GetProperty("folder").GetString().ShouldBe(folder);
        FolderApi.Placed(FolderApi.Own(await FolderApi.LibraryAsync(mine), deck)).ShouldBe((folder, false));

        var takenOut = await SlideCalls.OkAsync(agent, "move_to_folder", new { deck, folder = "none" });

        takenOut.GetProperty("folder").GetString().ShouldBeNull();
        FolderApi.Placed(FolderApi.Own(await FolderApi.LibraryAsync(mine), deck)).ShouldBe((null, false));
    }

    [Test]
    public async Task PinDeck_WhenCalled_ShouldPinAndUnpin()
    {
        var me = TestUser.NewApproved();
        using var mine = ClientFor(me);
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, me);
        var deck = await DeckSeed.CreateDeckAsync(agent);

        var pinned = await SlideCalls.OkAsync(agent, "pin_deck", new { deck, pinned = true });

        pinned.GetProperty("deck").GetString().ShouldBe(deck);
        pinned.GetProperty("pinned").GetBoolean().ShouldBeTrue();
        FolderApi.Placed(FolderApi.Own(await FolderApi.LibraryAsync(mine), deck)).ShouldBe((null, true));

        await SlideCalls.OkAsync(agent, "pin_deck", new { deck, pinned = false });

        FolderApi.Placed(FolderApi.Own(await FolderApi.LibraryAsync(mine), deck)).ShouldBe((null, false));
    }

    // One of each kind of refusal: a bad field, a clash, an unknown folder, an unknown deck and a deck that follows.
    [Test]
    public async Task Tools_WhenRefused_ShouldSayWhatTheRoutesSay()
    {
        var me = TestUser.NewApproved();
        using var mine = ClientFor(me);
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, me);
        var parent = await DeckSeed.CreateDeckAsync(agent);
        var inside = await DeckSeed.CreateDeckAsync(agent);
        await FamilySeed.PutInsideAsync(Factory, inside, parent);
        var folder = await FolderApi.CreateAsync(mine, "Talks");

        (await SlideCalls.ErrorAsync(agent, "create_folder", new { name = " " })).ShouldBe("name: give the folder a name");
        (await SlideCalls.ErrorAsync(agent, "create_folder", new { name = "talks" })).ShouldBe("You already have a folder called \"talks\".");
        (await SlideCalls.ErrorAsync(agent, "rename_folder", new { folder = "fld_nothing", name = "New" })).ShouldBe("Folder not found");
        (await SlideCalls.ErrorAsync(agent, "pin_deck", new { deck = "nothinghere1", pinned = true })).ShouldBe("Deck not found");
        (await SlideCalls.ErrorAsync(agent, "move_to_folder", new { deck = inside, folder })).ShouldBe("This deck follows the deck it is inside.");

        FolderApi.Folders(await FolderApi.LibraryAsync(mine)).ShouldBe([(folder, "Talks")]);
    }

    [Test]
    public async Task Tools_WhenTheFolderIsSomeoneElses_ShouldSayFolderNotFoundAndChangeNothing()
    {
        using var them = ClientFor(TestUser.NewApproved());
        var theirs = await FolderApi.CreateAsync(them, "Theirs");
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.NewApproved());
        var deck = await DeckSeed.CreateDeckAsync(agent);

        (await SlideCalls.ErrorAsync(agent, "rename_folder", new { folder = theirs, name = "Taken over" })).ShouldBe("Folder not found");
        (await SlideCalls.ErrorAsync(agent, "delete_folder", new { folder = theirs, confirmed = true })).ShouldBe("Folder not found");
        (await SlideCalls.ErrorAsync(agent, "move_to_folder", new { deck, folder = theirs })).ShouldBe("Folder not found");

        FolderApi.Folders(await FolderApi.LibraryAsync(them)).ShouldBe([(theirs, "Theirs")]);
    }
}
