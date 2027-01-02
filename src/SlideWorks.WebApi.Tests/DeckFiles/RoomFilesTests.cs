using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.DeckFiles;
using SlideWorks.WebApi.Features.DeckFiles.Room;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.DeckFiles;

// Who in the room gets a file (SW-569 C7): one test for each case of the rule, on seeded rows.
[TestFixture]
public class RoomFilesTests : DeckFileFixture
{
    [Test]
    public async Task ForSession_WhenAnAudienceFileWithASlideIsNotHandedOut_ShouldNotGiveIt()
    {
        var (deck, session) = await LiveDeckAsync();
        await SeedAsync(deck, "worksheet.pdf", slides: [1]);
        var control = await SeedAsync(deck, "budget.xlsx");

        var files = await RoomAsync(deck, session);

        files.Select(f => f.Id).ShouldBe([control]);
    }

    [Test]
    public async Task ForSession_WhenAFileIsHandedOut_ShouldGiveIt()
    {
        var (deck, session) = await LiveDeckAsync();
        var slides = await SlideIdsAsync(deck);
        var seeded = await DeckFileSeed.AddAsync(Factory, deck, "worksheet.pdf", versions: [new byte[2048]], slides: [1], toAudience: true);
        await DeckFileSeed.HandOutAsync(Factory, deck, seeded.Id);

        var file = (await RoomAsync(deck, session)).ShouldHaveSingleItem();

        file.Id.ShouldBe(seeded.Id);
        file.Name.ShouldBe("worksheet.pdf");
        file.Kind.ShouldBe("PDF");
        file.Size.ShouldBe(DeckFileNames.SizeLabel(2048));
        file.VersionId.ShouldBe(seeded.VersionIds[0]);
        file.SlideIds.ShouldBe([slides[0]]);
    }

    [Test]
    public async Task ForSession_WhenAFileGoesWithNoSlide_ShouldGiveItWithoutHandOut()
    {
        var (deck, session) = await LiveDeckAsync();
        var file = await SeedAsync(deck, "budget.xlsx");

        var files = await RoomAsync(deck, session);

        files.Select(f => f.Id).ShouldBe([file]);
        files[0].SlideIds.ShouldBeEmpty();
    }

    [Test]
    public async Task ForSession_WhenAFileIsForPresentersOnly_ShouldNeverGiveIt()
    {
        var (deck, session) = await LiveDeckAsync();
        var handedOut = (await DeckFileSeed.AddAsync(Factory, deck, "answers.pdf", slides: [1])).Id;
        await DeckFileSeed.HandOutAsync(Factory, deck, handedOut);
        await DeckFileSeed.AddAsync(Factory, deck, "script.txt");
        var control = await SeedAsync(deck, "budget.xlsx");

        var files = await RoomAsync(deck, session);

        files.Select(f => f.Id).ShouldBe([control]);
    }

    [Test]
    public async Task ForSession_WhenAFileIsRemoved_ShouldNotGiveIt()
    {
        var (deck, session) = await LiveDeckAsync();
        var removed = (await DeckFileSeed.AddAsync(Factory, deck, "old.pdf", toAudience: true, removed: true)).Id;
        await DeckFileSeed.HandOutAsync(Factory, deck, removed);
        var control = await SeedAsync(deck, "budget.xlsx");

        var files = await RoomAsync(deck, session);

        files.Select(f => f.Id).ShouldBe([control]);
    }

    [Test]
    public async Task ForSession_WhenAFilesOnlySlideIsDeleted_ShouldGiveItWithoutHandOut()
    {
        var (deck, session) = await LiveDeckAsync();
        var file = await SeedAsync(deck, "worksheet.pdf", slides: [1]);
        await DeleteSlideAsync(deck, 1);

        var files = await RoomAsync(deck, session);

        files.Select(f => f.Id).ShouldBe([file]);
        files[0].SlideIds.ShouldBeEmpty();
    }

    [Test]
    public async Task ForSession_WhenOneOfAFilesTwoSlidesIsDeleted_ShouldStillNeedHandOut()
    {
        var (deck, session) = await LiveDeckAsync();
        var file = await SeedAsync(deck, "worksheet.pdf", slides: [1, 2]);
        await DeleteSlideAsync(deck, 1);

        (await RoomAsync(deck, session)).ShouldBeEmpty();
        await DeckFileSeed.HandOutAsync(Factory, deck, file);

        (await RoomAsync(deck, session)).ShouldHaveSingleItem().SlideIds.Count.ShouldBe(1);
    }

    [Test]
    public async Task ForSession_WhenAFileWasHandedOutInAnEarlierSession_ShouldNotGiveIt()
    {
        var (deck, earlier) = await LiveDeckAsync();
        var file = await SeedAsync(deck, "worksheet.pdf", slides: [1]);
        await DeckFileSeed.HandOutAsync(Factory, deck, file);
        (await DeckFileSeed.EndSessionAsync(Factory, deck, daysAgo: 2)).ShouldBe(earlier);
        var now = await GoLiveAsync(deck);

        (await RoomAsync(deck, now)).ShouldBeEmpty();
        (await RoomAsync(deck, earlier)).Select(f => f.Id).ShouldBe([file]);
    }

    [Test]
    public async Task ForSession_WhenAHandedOutFileIsReplaced_ShouldGiveTheNewVersion()
    {
        var (deck, session) = await LiveDeckAsync();
        var seeded = await DeckFileSeed.AddAsync(Factory, deck, "worksheet.pdf", versions: [new byte[10], new byte[20]], inUse: 1, slides: [1], toAudience: true);
        await DeckFileSeed.HandOutAsync(Factory, deck, seeded.Id);
        (await RoomAsync(deck, session)).ShouldHaveSingleItem().VersionId.ShouldBe(seeded.VersionIds[0]);

        await using (var scope = Factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            await db.DeckFiles.Where(f => f.Id == seeded.Id).ExecuteUpdateAsync(s => s.SetProperty(f => f.CurrentVersion, 2));
        }

        var file = (await RoomAsync(deck, session)).ShouldHaveSingleItem();
        file.VersionId.ShouldBe(seeded.VersionIds[1]);
        file.Size.ShouldBe(DeckFileNames.SizeLabel(20));
    }

    [Test]
    public async Task ForSession_ShouldOrderBySlideThenName()
    {
        var (deck, session) = await LiveDeckAsync();
        var loose = await SeedAsync(deck, "a-loose.pdf");
        var second = await SeedAsync(deck, "b.pdf", slides: [2]);
        var first = await SeedAsync(deck, "z.pdf", slides: [1]);
        await DeckFileSeed.HandOutAsync(Factory, deck, second);
        await DeckFileSeed.HandOutAsync(Factory, deck, first);

        var files = await RoomAsync(deck, session);

        files.Select(f => f.Id).ShouldBe([first, second, loose]);
    }

    [Test]
    public async Task Offered_ShouldSayWhetherTheDeckHasALiveAudienceFile()
    {
        var (deck, _) = await LiveDeckAsync();
        await DeckFileSeed.AddAsync(Factory, deck, "script.txt");
        await DeckFileSeed.AddAsync(Factory, deck, "old.pdf", toAudience: true, removed: true);
        var before = await OfferedAsync(deck);

        // Offered before Hand out: the file has a slide and no handout.
        await SeedAsync(deck, "worksheet.pdf", slides: [1]);

        before.ShouldBeFalse();
        (await OfferedAsync(deck)).ShouldBeTrue();
    }

    private async Task<string> SeedAsync(string deck, string name, IReadOnlyList<int>? slides = null)
        => (await DeckFileSeed.AddAsync(Factory, deck, name, slides: slides, toAudience: true)).Id;

    private async Task<(string Deck, Guid Session)> LiveDeckAsync()
    {
        var deck = await DeckWithSlideAsync();
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);
        await Decks.DeckSeed.AddSlideAsync(agent, deck, "bullets", """{ "headline": "How", "items": ["Three", "Four"] }""");
        return (deck, await GoLiveAsync(deck));
    }

    private async Task<Guid> GoLiveAsync(string deck)
    {
        using var response = await Client.PostAsync($"/api/decks/{deck}/live", null);
        response.EnsureSuccessStatusCode();
        return await ReadDbAsync(db => db.AudienceSessions.Where(s => s.DeckId == deck && s.EndedAt == null).Select(s => s.Id).SingleAsync());
    }

    private Task<List<Guid>> SlideIdsAsync(string deck)
        => ReadDbAsync(db => db.Slides.Where(s => s.DeckId == deck && s.DeletedAt == null).OrderBy(s => s.Position).Select(s => s.Id).ToListAsync());

    private async Task DeleteSlideAsync(string deck, int number)
    {
        var id = (await SlideIdsAsync(deck))[number - 1];
        var now = Factory.Services.GetRequiredService<TimeProvider>().GetUtcNow();
        await ReadDbAsync(db => db.Slides.Where(s => s.Id == id).ExecuteUpdateAsync(s => s.SetProperty(x => x.DeletedAt, now)));
    }

    private async Task<IReadOnlyList<RoomFile>> RoomAsync(string deck, Guid session)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<RoomFiles>().ForSessionAsync(deck, session);
    }

    private async Task<bool> OfferedAsync(string deck)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<RoomFiles>().OfferedAsync(deck);
    }
}
