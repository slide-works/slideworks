using System.Net.Http.Json;
using System.Text.Json;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Slides;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.DeckFiles;

// The files of GET /api/decks/{id}/presenter (SW-569 C9): the deck's live files, and which were handed out in the open
// session.
[TestFixture]
[CancelAfter(120000)]
public class PresenterFilesTests : HandOutFixture
{
    [Test]
    public async Task Presenter_WhenTheDeckHasFiles_ShouldListThemBySlideThenName()
    {
        var deck = await DeckWithTwoSlidesAsync();
        var script = (await DeckFileSeed.AddAsync(Factory, deck, "script.txt")).Id;
        var second = (await DeckFileSeed.AddAsync(Factory, deck, "budget.xlsx", slides: [2, 1], note: "Last year's numbers.", toAudience: true)).Id;
        var first = (await DeckFileSeed.AddAsync(Factory, deck, "agenda.pdf", slides: [2])).Id;
        await DeckFileSeed.AddAsync(Factory, deck, "old.pdf", slides: [1], removed: true);

        var files = await PresenterFilesAsync(deck);

        files.Select(f => f.Text("id")).ShouldBe([second, first, script]);
        var budget = files[0];
        budget.EnumerateObject().Select(p => p.Name).ShouldBe(["id", "name", "size", "audience", "note", "slides", "handedOut"]);
        (budget.Text("name"), budget.Text("size"), budget.Text("note")).ShouldBe(("budget.xlsx", "11 B", "Last year's numbers."));
        budget.GetProperty("audience").GetBoolean().ShouldBeTrue();
        Slides(budget).ShouldBe([1, 2]);
        Slides(files[2]).ShouldBeEmpty();
        files[2].GetProperty("audience").GetBoolean().ShouldBeFalse();
        files.Select(f => f.GetProperty("handedOut").GetBoolean()).ShouldBe([false, false, false]);
    }

    [Test]
    public async Task Presenter_WhenTheDeckHasOnlyRemovedFiles_ShouldLeaveThemOff()
    {
        var deck = await DeckWithTwoSlidesAsync();
        await DeckFileSeed.AddAsync(Factory, deck, "old.pdf", removed: true);

        var view = await PresenterViewAsync(deck);

        view.GetProperty("slides").GetArrayLength().ShouldBe(2);
        view.TryGetProperty("files", out _).ShouldBeFalse();
    }

    [Test]
    public async Task Presenter_WhenAFileWasHandedOut_ShouldSayWhichOne()
    {
        var (deck, _) = await GoLiveWithTwoSlidesAsync();
        var handedOut = await GivenWaitingFileAsync(deck, "one.pdf");
        await GivenWaitingFileAsync(deck, "two.pdf");

        (await StatusOfPressAsync(deck, handedOut)).ShouldBe(204);

        (await HandedOutAsync(deck)).ShouldBe([("one.pdf", true), ("two.pdf", false)]);
    }

    [Test]
    public async Task Presenter_WhenHandedOutInAnEarlierSession_ShouldNotSayHandedOut()
    {
        var (deck, _) = await GoLiveWithTwoSlidesAsync();
        var file = await GivenWaitingFileAsync(deck);
        (await StatusOfPressAsync(deck, file)).ShouldBe(204);
        var during = await HandedOutAsync(deck);
        await EndAsync(deck);
        var ended = await HandedOutAsync(deck);
        await StartAsync(deck);

        var next = await HandedOutAsync(deck);

        during.ShouldBe([("worksheet.pdf", true)]);
        ended.ShouldBe([("worksheet.pdf", false)]);
        next.ShouldBe([("worksheet.pdf", false)]);
        (await HandoutCountAsync(file)).ShouldBe(1);
        (await StatusOfPressAsync(deck, file)).ShouldBe(204);
        (await HandoutCountAsync(file)).ShouldBe(2);
    }

    [Test]
    public async Task Presenter_WhenTheSlideMovesAndIsThenDeleted_ShouldFollowItAndStayHandedOut()
    {
        var (deck, _) = await GoLiveWithTwoSlidesAsync();
        var file = await GivenWaitingFileAsync(deck);
        var session = await OpenSessionAsync(deck);
        (await StatusOfPressAsync(deck, file)).ShouldBe(204);
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);

        await SlideCalls.OkAsync(agent, "move_slide", new { deck, slide = 1, to = 2 });
        var moved = (await PresenterFilesAsync(deck)).Single();
        await SlideCalls.OkAsync(agent, "delete_slide", new { deck, slide = 2 });
        var deleted = (await PresenterFilesAsync(deck)).Single();
        var again = await StatusOfPressAsync(deck, file);

        Slides(moved).ShouldBe([2]);
        Slides(deleted).ShouldBeEmpty();
        moved.GetProperty("handedOut").GetBoolean().ShouldBeTrue();
        deleted.GetProperty("handedOut").GetBoolean().ShouldBeTrue();
        again.ShouldBe(204);
        (await RoomAsync(deck, session)).ShouldBe([file]);
        (await HandedOutEntriesAsync(deck)).ShouldBe(["handed out worksheet.pdf"]);
    }

    private static IEnumerable<int> Slides(JsonElement file) => file.GetProperty("slides").EnumerateArray().Select(n => n.GetInt32());

    private async Task<JsonElement> PresenterViewAsync(string deck)
        => await Client.GetFromJsonAsync<JsonElement>($"/api/decks/{deck}/presenter");

    private async Task<IReadOnlyList<JsonElement>> PresenterFilesAsync(string deck)
        => [.. (await PresenterViewAsync(deck)).GetProperty("files").EnumerateArray()];

    private async Task<IReadOnlyList<(string, bool)>> HandedOutAsync(string deck)
        => [.. (await PresenterFilesAsync(deck)).Select(f => (f.Text("name"), f.GetProperty("handedOut").GetBoolean()))];

}
