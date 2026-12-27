using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Decks.Families;
using SlideWorks.WebApi.Features.Sharing.Limits;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Slides;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Decks;

// set_parent: the same move as the Decks page, reading the current parent itself (C5).
[TestFixture]
public class SetParentToolTests : ApiTestFixture
{
    protected override Dictionary<string, string?> ExtraConfig
        => new() { [SharingLimits.NEW_PER_HOUR_KEY] = "10000", [SharingLimits.NEW_PER_DAY_KEY] = "10000" };

    [Test]
    public async Task SetParent_WhenTheParentIsShared_ShouldAnswerWhoCanNowOpenIt()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var parent = await DeckSeed.CreateDeckAsync(agent);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        await MoveDeckTests.ShareAsync(Client, parent, "named", (TestUser.Alex, "read"));

        var result = await SlideCalls.OkAsync(agent, "set_parent", new { deck, parent });

        result.GetProperty("parent").GetString().ShouldBe(parent);
        var shared = result.GetProperty("now_shared_with");
        shared.GetProperty("level").GetString().ShouldBe("named");
        shared.GetProperty("viewerCount").GetInt32().ShouldBe(1);
        shared.GetProperty("teamCount").GetInt32().ShouldBe(0);
    }

    [Test]
    public async Task SetParent_WhenNone_ShouldTakeItOutIntoTheParentsFolder()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var parent = await DeckSeed.CreateDeckAsync(agent);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        var theirs = await FamilySeed.FolderAsync(Factory, TestUser.Sam, $"Family {deck}");
        var own = await FamilySeed.FolderAsync(Factory, TestUser.Sam, $"Own {deck}");
        await FamilySeed.PlaceAsync(Factory, TestUser.Sam, parent, theirs);
        await FamilySeed.PlaceAsync(Factory, TestUser.Sam, deck, own);
        await SlideCalls.OkAsync(agent, "set_parent", new { deck, parent });

        var result = await SlideCalls.OkAsync(agent, "set_parent", new { deck, parent = "none" });

        result.GetProperty("parent").ValueKind.ShouldBe(JsonValueKind.Null);
        result.GetProperty("now_shared_with").ValueKind.ShouldBe(JsonValueKind.Null);
        (await StoredAsync(deck)).ShouldBe((null, theirs));
    }

    [Test]
    public async Task SetParent_WhenNoneForADeckInNoParent_ShouldKeepItsFolder()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        var folder = await FamilySeed.FolderAsync(Factory, TestUser.Sam, $"Stays {deck}");
        await FamilySeed.PlaceAsync(Factory, TestUser.Sam, deck, folder);

        var result = await SlideCalls.OkAsync(agent, "set_parent", new { deck, parent = "none" });

        result.GetProperty("parent").ValueKind.ShouldBe(JsonValueKind.Null);
        (await StoredAsync(deck)).ShouldBe((null, folder));
    }

    [Test]
    public async Task SetParent_WhenNoneOutOfAHiddenParent_ShouldKeepTheDecksOwnFolderAndNeverNameTheParent()
    {
        await using var sam = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        await using var alex = await McpTestClient.ConnectAsAsync(Factory, TestUser.Alex);
        using var alexClient = ClientFor(TestUser.Alex);
        var parent = await DeckSeed.CreateDeckAsync(alex, "Quarterly secrets");
        await MoveDeckTests.ShareAsync(alexClient, parent, "named", (TestUser.Sam, "write"));
        var deck = await DeckSeed.CreateDeckAsync(sam);
        var folder = await FamilySeed.FolderAsync(Factory, TestUser.Sam, $"Mine {deck}");
        await FamilySeed.PlaceAsync(Factory, TestUser.Sam, deck, folder);
        await SlideCalls.OkAsync(sam, "set_parent", new { deck, parent });
        await MoveDeckTests.ShareAsync(alexClient, parent, "private");

        var result = await SlideCalls.OkAsync(sam, "set_parent", new { deck, parent = "none" });

        result.GetRawText().ShouldNotContain(parent);
        result.GetRawText().ShouldNotContain("Quarterly secrets");
        (await StoredAsync(deck)).ShouldBe((null, folder));
    }

    [Test]
    public async Task SetParent_WhenRefused_ShouldSayWhyAndChangeNothing()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        await using var alex = await McpTestClient.ConnectAsAsync(Factory, TestUser.Alex);
        var deck = await DeckSeed.CreateDeckAsync(agent);

        (await SlideCalls.ErrorAsync(agent, "set_parent", new { deck, parent = deck })).ShouldBe(DeckFamilies.INSIDE_ITSELF);
        (await SlideCalls.ErrorAsync(alex, "set_parent", new { deck, parent = "none" })).ShouldBe("Deck not found");

        (await StoredAsync(deck)).ShouldBe((null, null));
    }

    private async Task<(string? Parent, string? Folder)> StoredAsync(string deck)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var parent = await db.Decks.Where(d => d.Id == deck).Select(d => d.ParentId).SingleAsync();
        var folder = await db.DeckPlacements.Where(p => p.DeckId == deck).Select(p => p.FolderId).SingleOrDefaultAsync();
        return (parent, folder);
    }
}
