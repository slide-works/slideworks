using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Tests.Join;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Sharing;

// The share card and the guest page's link follow the parent's sharing (SW-1922 C2). Each test makes its own decks, owned
// by Sam, shares them through the sharing PUT and puts them inside by row (FamilySeed).
[TestFixture]
[CancelAfter(60000)]
public class FamilyLinkTests : JoinFixture
{
    private FakeRenderEngine Engine => Factory.Services.GetRequiredService<FakeRenderEngine>();

    [Test]
    public async Task Card_WhenTheParentIsSharedByLink_ShouldNameTheDeck()
    {
        var (deck, _) = await FamilyAsync(parentLevel: "link");
        using var anonymous = ClientFor(TestUser.Anonymous);

        using var card = await anonymous.GetAsync($"/api/cards/{deck}.png");

        card.StatusCode.ShouldBe(HttpStatusCode.OK, await card.Content.ReadAsStringAsync());
        card.Headers.ETag!.Tag.ShouldStartWith($"\"{deck}:");
        card.Headers.ETag.Tag.ShouldEndWith(":link\"");
        Engine.Calls.ShouldContain(deck);
    }

    [Test]
    public async Task Card_WhenTakenOutOfTheParent_ShouldBeTheGenericOneAgain()
    {
        var (deck, parent) = await FamilyAsync(parentLevel: "link");
        using var anonymous = ClientFor(TestUser.Anonymous);
        using var inside = await anonymous.GetAsync($"/api/cards/{deck}.png");
        inside.Headers.ETag!.Tag.ShouldStartWith($"\"{deck}:");

        using var moved = await Client.PutAsJsonAsync(
            $"/api/decks/{deck}/parent", new { parentId = (string?)null, folderId = (string?)null, fromParentId = parent });
        moved.StatusCode.ShouldBe(HttpStatusCode.OK, await moved.Content.ReadAsStringAsync());
        using var again = new HttpRequestMessage(HttpMethod.Get, $"/api/cards/{deck}.png");
        again.Headers.IfNoneMatch.Add(inside.Headers.ETag);
        using var after = await anonymous.SendAsync(again);

        after.StatusCode.ShouldBe(HttpStatusCode.OK);
        after.Headers.ETag!.Tag.ShouldBe("\"generic\"");
    }

    [Test]
    public async Task Card_WhenAPrivateDeckIsInANamedParent_ShouldNameNothing()
    {
        var (deck, _) = await FamilyAsync(parentLevel: "named");
        using var anonymous = ClientFor(TestUser.Anonymous);

        using var card = await anonymous.GetAsync($"/api/cards/{deck}.png");

        card.StatusCode.ShouldBe(HttpStatusCode.OK, await card.Content.ReadAsStringAsync());
        card.Headers.ETag!.Tag.ShouldBe("\"generic\"");
        Engine.Calls.ShouldContain(FakeRenderEngine.GENERIC);
        Engine.Calls.ShouldNotContain(deck);
    }

    [Test]
    public async Task Guest_WhenTheParentIsSharedByLink_ShouldGetTheDecksLink()
    {
        var (deck, _) = await FamilyAsync(parentLevel: "link");

        var link = await GuestLinkAsync(deck);

        link.GetString().ShouldNotBeNull().ShouldStartWith($"{TestAppFactory.PUBLIC_URL}/");
        link.GetString().ShouldNotBeNull().ShouldContain(deck);
    }

    [Test]
    public async Task Guest_WhenAPrivateDeckIsInANamedParent_ShouldGetNoLink()
    {
        var (deck, _) = await FamilyAsync(parentLevel: "named");

        var link = await GuestLinkAsync(deck);

        link.ValueKind.ShouldBe(JsonValueKind.Null);
    }

    [Test]
    public async Task Card_WhenTheParentIsInTrash_ShouldBeTheGenericOne()
    {
        var (deck, parent) = await FamilyAsync(parentLevel: "link");
        using var anonymous = ClientFor(TestUser.Anonymous);
        using var before = await anonymous.GetAsync($"/api/cards/{deck}.png");

        await TrashAsync(parent);
        using var after = await anonymous.GetAsync($"/api/cards/{deck}.png");

        before.Headers.ETag!.Tag.ShouldStartWith($"\"{deck}:");
        after.Headers.ETag!.Tag.ShouldBe("\"generic\"");
    }

    [Test]
    public async Task Guest_WhenTheParentIsInTrash_ShouldGetNoLink()
    {
        var (deck, parent) = await FamilyAsync(parentLevel: "link");
        var before = await GuestLinkAsync(deck);

        await TrashAsync(parent);
        var after = await GuestLinkAsync(deck);

        before.ValueKind.ShouldBe(JsonValueKind.String);
        after.ValueKind.ShouldBe(JsonValueKind.Null);
    }

    // The parent alone, its deck left pointing at it, which no route does: deleting a parent takes the owner's decks too.
    private async Task TrashAsync(string parent)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var moved = await scope.ServiceProvider.GetRequiredService<AppDbContext>().Decks
            .Where(d => d.Id == parent)
            .ExecuteUpdateAsync(set => set.SetProperty(d => d.DeletedAt, DateTimeOffset.UnixEpoch));
        moved.ShouldBe(1);
    }

    // A private deck of Sam's inside a parent of Sam's at this level.
    private async Task<(string Deck, string Parent)> FamilyAsync(string parentLevel)
    {
        var parent = await SharingApi.CreateDeckAsync(Client, "The series");
        await SharingApi.PutOkAsync(Client, parent, parentLevel, parentLevel == "named" ? ["viewer@example.com"] : []);
        var deck = await SharingApi.CreateDeckAsync(Client, "Part one");
        await FamilySeed.PutInsideAsync(Factory, deck, parent);
        return (deck, parent);
    }

    private async Task<JsonElement> GuestLinkAsync(string deck)
    {
        Open(CODE, deck);
        using var anonymous = ClientFor(TestUser.Anonymous);
        var view = await anonymous.GetFromJsonAsync<JsonElement>($"/api/join/{CODE}");
        return view.GetProperty("deckUrl");
    }
}
