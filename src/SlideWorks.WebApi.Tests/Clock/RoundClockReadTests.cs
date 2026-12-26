using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Realtime;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Clock;

// The clock on the routes and events that read a round. Nothing opens a round with a limit yet, so each test puts the
// limit on the round's row.
[TestFixture]
public class RoundClockReadTests : PollTestFixture
{
    private const int LIMIT_MS = 60_000;

    [Test]
    public async Task Poll_WhenTheOpenRoundHasALimit_ShouldCarryItsClockUntilItCloses()
    {
        var poll = await SeedPollAsync();
        var round = await Rows.RoundAsync(poll.SlideId, poll.SessionId);
        var closesAt = Clock.GetUtcNow().AddSeconds(45);
        await Rows.LimitAsync(round.Id, LIMIT_MS, closesAt);
        await RefreshAudienceAsync(poll.DeckId);
        await using var guest = await GuestClient.ConnectAsync(Factory);
        await guest.Connection.InvokeAsync("JoinAudience", poll.Code);
        await using var owner = await HubReceiver.StartAsync(Factory, SignedInAs);
        await owner.Connection.InvokeAsync("WatchAudience", poll.DeckId);
        var expected = ClockAt(closesAt);

        var control = await Client.GetFromJsonAsync<JsonElement>($"/api/decks/{poll.DeckId}/polls/{poll.Slide}");
        var view = await (await guest.GetPollAsync(poll.Code)).Content.ReadFromJsonAsync<JsonElement>();
        using var closed = await Client.PostAsync($"/api/decks/{poll.DeckId}/polls/{poll.Slide}/close", null);
        var after = await closed.Content.ReadFromJsonAsync<JsonElement>();

        ClockOf(control).ShouldBe(expected);
        ClockOf(view.GetProperty("activity")).ShouldBe(expected);
        after.GetProperty("phase").GetString().ShouldBe("closed");
        after.TryGetProperty("clock", out _).ShouldBeFalse();
    }

    [Test]
    public async Task Poll_WhenPublished_ShouldCarryTheClockInTheEvent()
    {
        var poll = await SeedPollAsync();
        // Reveal is refused while the room sees the counts anyway.
        await Rows.SettingsAsync(poll.SlideId, PollSettings.Default with { Results = PollResults.AfterClose });
        var round = await Rows.RoundAsync(poll.SlideId, poll.SessionId);
        var closesAt = Clock.GetUtcNow().AddSeconds(45);
        await Rows.LimitAsync(round.Id, LIMIT_MS, closesAt);
        await using var owner = await HubReceiver.StartAsync(Factory, SignedInAs);
        await owner.Connection.InvokeAsync("WatchAudience", poll.DeckId);

        using var revealed = await Client.PostAsync($"/api/decks/{poll.DeckId}/polls/{poll.Slide}/reveal", null);
        revealed.EnsureSuccessStatusCode();
        var control = await NextOfAsync(owner, "pollControl");

        ClockOf(control.GetProperty("control")).ShouldBe(ClockAt(closesAt));
    }

    [TestCase("word-cloud", "wordCloud")]
    [TestCase("open-text", "openText")]
    public async Task OpenResponse_WhenTheOpenRoundHasALimit_ShouldCarryItsClockUntilItCloses(string layout, string eventType)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        await DeckSeed.AddSlideAsync(agent, deck, layout, """{"question":"How did this sprint feel?"}""");
        using var live = await Client.PostAsync($"/api/decks/{deck}/live", null);
        var code = (await live.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("code").GetString()!;
        var route = $"/api/decks/{deck}/slides/1/response";
        using var opened = await Client.PostAsync($"{route}/open", null);
        opened.EnsureSuccessStatusCode();
        var closesAt = Clock.GetUtcNow().AddSeconds(45);
        await LimitOpenRoundAsync(deck, closesAt);
        await using var guest = await GuestClient.ConnectAsync(Factory);
        await guest.Connection.InvokeAsync("JoinAudience", code);
        await using var owner = await HubReceiver.StartAsync(Factory, SignedInAs);
        await owner.Connection.InvokeAsync("WatchAudience", deck);
        var expected = ClockAt(closesAt);

        var control = await Client.GetFromJsonAsync<JsonElement>(route);
        var view = await (await guest.GetPathAsync($"/api/join/{code}/slides/1/response")).Content.ReadFromJsonAsync<JsonElement>();
        var mine = layout == "word-cloud"
            ? await guest.PutPathAsync($"/api/join/{code}/slides/1/words", new { round = view.GetProperty("round").GetString(), revision = 0, words = new[] { "calm" } })
            : await guest.PutPathAsync($"/api/join/{code}/slides/1/answer", new { round = view.GetProperty("round").GetString(), revision = 0, text = "Calm" });
        mine.EnsureSuccessStatusCode();
        var sent = await NextOfAsync(owner, eventType);
        using var closed = await Client.PostAsync($"{route}/close", null);
        var after = await closed.Content.ReadFromJsonAsync<JsonElement>();

        ClockOf(control).ShouldBe(expected);
        ClockOf(view).ShouldBe(expected);
        ClockOf(sent).ShouldBe(expected);
        after.GetProperty("phase").GetString().ShouldBe("closed");
        after.TryGetProperty("clock", out _).ShouldBeFalse();
    }

    private async Task LimitOpenRoundAsync(string deck, DateTimeOffset closesAt)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var response = await db.OpenResponses.SingleAsync(r => r.DeckId == deck);
        var round = await db.OpenRounds.SingleAsync(r => r.OpenResponseId == response.Id);
        round.LimitMs = LIMIT_MS;
        round.ClosesAt = closesAt;
        await db.SaveChangesAsync();
    }

    private RoundClock ClockAt(DateTimeOffset closesAt) => new(closesAt.ToUnixTimeMilliseconds(), LIMIT_MS, Clock.GetUtcNow().ToUnixTimeMilliseconds());

    private static RoundClock ClockOf(JsonElement record) => record.GetProperty("clock").Deserialize<RoundClock>(JsonSerializerOptions.Web)!;

    private static async Task<JsonElement> NextOfAsync(HubReceiver receiver, string type)
    {
        var next = await receiver.NextAudienceAsync();
        while (next.GetProperty("type").GetString() != type)
        {
            next = await receiver.NextAudienceAsync();
        }
        return next;
    }
}
