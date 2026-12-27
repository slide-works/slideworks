using System.Net;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Tests.Sharing;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Decks;

// SW-1922 C4: a pin is one person's, on any deck in their library.
[TestFixture]
public class PinsTests : ApiTestFixture
{
    [Test]
    public async Task Pin_WhenMine_ShouldShowInTheLibrary()
    {
        var deck = await SharingApi.CreateDeckAsync(Client);

        await FolderApi.NoContentAsync(FolderApi.PinAsync(Client, deck));
        FolderApi.Placed(FolderApi.Own(await FolderApi.LibraryAsync(Client), deck)).ShouldBe((null, true));

        await FolderApi.NoContentAsync(FolderApi.PinAsync(Client, deck, pinned: false));
        FolderApi.Placed(FolderApi.Own(await FolderApi.LibraryAsync(Client), deck)).ShouldBe((null, false));
    }

    [Test]
    public async Task Pin_WhenPinnedAgain_ShouldKeepTheFirstTime()
    {
        var deck = await SharingApi.CreateDeckAsync(Client);
        await FolderApi.NoContentAsync(FolderApi.PinAsync(Client, deck));
        var first = Clock.GetUtcNow();
        Clock.Advance(TimeSpan.FromMinutes(1));

        await FolderApi.NoContentAsync(FolderApi.PinAsync(Client, deck));

        (await PinnedAtAsync(deck)).ShouldBe(first);
    }

    [Test]
    public async Task Pin_WhenSharedWithMe_ShouldShowInMyLibraryOnly()
    {
        using var alex = ClientFor(TestUser.Alex);
        using var mira = ClientFor(TestUser.Mira);
        var deck = await SharingApi.CreateDeckAsync(alex);
        await FolderApi.ShareAsync(alex, deck, TestUser.Sam, TestUser.Mira);

        await FolderApi.NoContentAsync(FolderApi.PinAsync(Client, deck));

        FolderApi.Placed(FolderApi.Shared(await FolderApi.LibraryAsync(Client), deck)).ShouldBe((null, true));
        FolderApi.Placed(FolderApi.Shared(await FolderApi.LibraryAsync(mira), deck)).ShouldBe((null, false));
        FolderApi.Placed(FolderApi.Own(await FolderApi.LibraryAsync(alex), deck)).ShouldBe((null, false));
    }

    [Test]
    public async Task Pin_WhenIHoldTheDeckOnlyByLink_ShouldSayDeckNotFound()
    {
        using var alex = ClientFor(TestUser.Alex);
        var deck = await SharingApi.CreateDeckAsync(alex);
        await SharingApi.PutOkAsync(alex, deck, "link");
        using var opened = await Client.GetAsync($"/api/play/{deck}");
        opened.StatusCode.ShouldBe(HttpStatusCode.OK);

        await FolderApi.RefusedAsync(FolderApi.PinAsync(Client, deck), HttpStatusCode.NotFound, "Deck not found");

        await using var scope = Factory.Services.CreateAsyncScope();
        (await scope.ServiceProvider.GetRequiredService<AppDbContext>().DeckPlacements.CountAsync(p => p.DeckId == deck)).ShouldBe(0);
    }

    [Test]
    public async Task Pin_WhenSentWithTheFirstFiling_ShouldSaveBoth()
    {
        var folder = await FolderApi.CreateAsync(Client, "At once");
        var decks = new List<string>();
        for (var i = 0; i < 5; i++)
        {
            decks.Add(await SharingApi.CreateDeckAsync(Client));
        }

        await Task.WhenAll(decks.SelectMany(deck => new[]
        {
            FolderApi.NoContentAsync(FolderApi.FileAsync(Client, deck, folder)),
            FolderApi.NoContentAsync(FolderApi.PinAsync(Client, deck)),
        }));

        var library = await FolderApi.LibraryAsync(Client);
        foreach (var deck in decks)
        {
            FolderApi.Placed(FolderApi.Own(library, deck)).ShouldBe((folder, true));
        }
    }

    private async Task<DateTimeOffset?> PinnedAtAsync(string deckId)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.DeckPlacements.Where(p => p.DeckId == deckId).Select(p => p.PinnedAt).SingleAsync();
    }
}
