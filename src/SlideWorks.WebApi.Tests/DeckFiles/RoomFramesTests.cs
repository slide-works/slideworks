using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Realtime.Presenting;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Slides;
using SlideWorks.WebApi.Tests.Realtime;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.DeckFiles;

// What reaches a phone that is already in the room when a file is handed out (SW-569 C10): the real relay, sessions and
// hub. SW-4's registry is stood in by a settable IPresentations, except on two instances.
[TestFixture]
[CancelAfter(180000)]
public class RoomFramesTests : HandOutFixture
{
    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        base.ConfigureTestServices!(services);
        services.AddSingleton<SettablePresentations>().AddSingleton<IPresentations>(provider => provider.GetRequiredService<SettablePresentations>());
    };

    [Test]
    public async Task HandOut_WhenLive_ShouldReachAPhoneThatIsAlreadyIn()
    {
        var (deck, code) = await GoLiveWithTwoSlidesAsync();
        var file = await GivenWaitingFileAsync(deck);
        await using var guest = await GuestClient.ConnectAsync(Factory);
        var joined = await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", code);
        await MoveAsync(deck, 1);
        var before = await guest.NextAudienceAsync();

        var status = await StatusOfPressAsync(deck, file);
        var handedOut = await guest.NextAudienceAsync();

        status.ShouldBe(204);
        FileIds(joined).ShouldBeEmpty();
        FileIds(before).ShouldBeEmpty();
        FileIds(handedOut).ShouldBe([file]);
        handedOut.GetProperty("files")[0].GetProperty("here").GetBoolean().ShouldBeTrue();
    }

    [Test]
    public async Task HandOut_WhenItHappens_ShouldNotMoveTheDeckRevision()
    {
        var (deck, code) = await GoLiveWithTwoSlidesAsync();
        var file = await GivenWaitingFileAsync(deck);
        await using var guest = await GuestClient.ConnectAsync(Factory);
        await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", code);
        await MoveAsync(deck, 1);
        var before = await guest.NextAudienceAsync();
        var stored = await StoredDeckAsync(deck);
        Clock.Advance(TimeSpan.FromMinutes(1));

        (await StatusOfPressAsync(deck, file)).ShouldBe(204);
        var after = await guest.NextAudienceAsync();

        FileIds(after).ShouldBe([file]);
        after.GetProperty("revision").GetInt64().ShouldBe(before.GetProperty("revision").GetInt64());
        (await StoredDeckAsync(deck)).ShouldBe(stored);
    }

    [Test]
    public async Task Audience_WhenAHandedOutFileIsKeptForPresentersAndGivenBack_ShouldLeaveThePhonesAndComeBack()
    {
        var (deck, code) = await GoLiveWithTwoSlidesAsync();
        var file = await GivenWaitingFileAsync(deck);
        (await StatusOfPressAsync(deck, file)).ShouldBe(204);
        await using var guest = await GuestClient.ConnectAsync(Factory);
        var joined = await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", code);

        await SetAudienceAsync(deck, file, false);
        var kept = await guest.NextAudienceAsync();
        await SetAudienceAsync(deck, file, true);
        var back = await guest.NextAudienceAsync();

        FileIds(joined).ShouldBe([file]);
        FileIds(kept).ShouldBeEmpty();
        FileIds(back).ShouldBe([file]);
    }

    [Test]
    public async Task Audience_WhenAHandedOutFilesSlideMovesAndIsThenDeleted_ShouldKeepTheFile()
    {
        var (deck, code) = await GoLiveWithTwoSlidesAsync();
        var file = await GivenWaitingFileAsync(deck);
        (await StatusOfPressAsync(deck, file)).ShouldBe(204);
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);

        await SlideCalls.OkAsync(agent, "move_slide", new { deck, slide = 1, to = 2 });
        await MoveAsync(deck, 2);
        var moved = await CurrentAsync(deck);
        await SlideCalls.OkAsync(agent, "delete_slide", new { deck, slide = 2 });
        await MoveAsync(deck, 1);
        await using var guest = await GuestClient.ConnectAsync(Factory);
        var deleted = await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", code);

        moved.Files.ShouldNotBeNull().Select(f => (f.Id, f.Here)).ShouldBe([(file, true)]);
        FileIds(deleted).ShouldBe([file]);
        deleted.GetProperty("files")[0].GetProperty("here").GetBoolean().ShouldBeFalse();
    }

    [Test]
    [NeedsRedis]
    public async Task HandOut_OnOneInstance_ShouldReachAPhoneOnTheOther()
    {
        await using var pods = await TwoInstances.StartAsync(Clock, configureServices: base.ConfigureTestServices);
        var (deck, code, file) = await GoLiveAsync(pods);
        await using var guest = await GuestClient.ConnectAsync(pods.B.Factory);
        var joined = await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", code);
        using var client = pods.A.ClientFor(TestUser.Sam);

        using var press = await PressAsync(client, deck, file);
        var pushed = await guest.NextAudienceAsync();

        press.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        FileIds(joined).ShouldBeEmpty();
        FileIds(pushed).ShouldBe([file]);
    }

    [Test]
    [NeedsRedis]
    public async Task HandOut_WhenPressedOnBothInstancesAtOnce_ShouldWriteOneRowAndOneEntry()
    {
        await using var pods = await TwoInstances.StartAsync(Clock, configureServices: base.ConfigureTestServices);
        var (deck, code, file) = await GoLiveAsync(pods);
        await using var guest = await GuestClient.ConnectAsync(pods.B.Factory);
        await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", code);
        using var onA = pods.A.ClientFor(TestUser.Sam);
        using var onB = pods.B.ClientFor(TestUser.Sam);
        var presses = new TwoPresses();
        BeforeAccess = _ => presses.ArriveAsync();

        var responses = await Task.WhenAll(PressAsync(onA, deck, file), PressAsync(onB, deck, file));
        BeforeAccess = null;
        var pushed = await guest.NextAudienceAsync();

        responses.Select(r => r.StatusCode).ShouldBe([HttpStatusCode.NoContent, HttpStatusCode.NoContent]);
        FileIds(pushed).ShouldBe([file]);
        await using var scope = pods.B.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        (await db.DeckFileHandouts.CountAsync(h => h.FileId == file)).ShouldBe(1);
        (await onB.SummariesAsync(deck)).Count(s => s == "handed out worksheet.pdf").ShouldBe(1);
    }

    private static async Task<(string Deck, string Code, string File)> GoLiveAsync(TwoInstances pods)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(pods.A.Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        await DeckSeed.AddSlideAsync(agent, deck, "bullets", """{ "headline": "Why", "items": ["One", "Two"] }""");
        var file = (await DeckFileSeed.AddAsync(pods.A.Factory, deck, "worksheet.pdf", slides: [1], toAudience: true)).Id;
        using var client = pods.A.ClientFor(TestUser.Sam);
        var code = (await client.PostAsync($"/api/decks/{deck}/live", null).OkAsync()).Text("code");
        return (deck, code, file);
    }

    private async Task MoveAsync(string deck, int slide)
    {
        var state = SettablePresentations.At(deck, slide, 0);
        Factory.Services.GetRequiredService<SettablePresentations>().Set(state);
        foreach (var observer in Factory.Services.GetServices<IPresentationObserver>())
        {
            await observer.OnChangedAsync(state);
        }
    }

    private async Task<AudienceState> CurrentAsync(string deck)
        => (await Factory.Services.GetRequiredService<IAudienceRelay>().CurrentAsync(deck, null)).ShouldNotBeNull();

    private Task<(long Revision, DateTimeOffset UpdatedAt)> StoredDeckAsync(string deck)
        => ReadDbAsync(async db =>
        {
            var row = await db.Decks.AsNoTracking().SingleAsync(d => d.Id == deck);
            return (row.Revision, row.UpdatedAt);
        });
}
