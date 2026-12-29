using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR.Client;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Presenting;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Realtime;

// SW-614's two sides joined on real parts, with nothing stood in: the timer goes in over MCP, the presenter runs it over
// the hub against the real registry, and guests get it from the real feed.
[TestFixture]
[CancelAfter(60000)]
public class CountdownPairTests : ApiTestFixture
{
    private const long MINUTE = 60_000;
    private const int TIMED = PresentingSeed.SLIDES + 1;

    [Test]
    public async Task Countdown_WhenThePresenterRunsIt_ShouldReachGuestsWithOneClockAndNeverTheKey()
    {
        var deck = await DeckWithATimerAsync();
        var presenter = await PresentationStates.ConnectAsync(Factory, TestUser.Sam);
        await presenter.JoinAsync(deck, "k-1");
        var code = await GoLiveAsync(deck);
        var received = new List<string>();
        await using var early = await GuestClient.ConnectAsync(Factory);
        received.Add((await early.Connection.InvokeAsync<JsonElement>("JoinAudience", code)).GetRawText());

        var moved = (await presenter.UpdateAsync(deck, TIMED, 0)).GetProperty("countdown");
        var key = moved.GetProperty("key").GetString()!;
        var closesAt = moved.GetProperty("clock").GetProperty("closesAt").GetInt64();
        moved.GetProperty("state").GetString().ShouldBe("running");
        closesAt.ShouldBe(Now + (5 * MINUTE));
        var pushed = await NextCountdownAsync(early, "running", received);
        pushed.GetProperty("here").GetBoolean().ShouldBeTrue();
        ClosesAtOf(pushed).ShouldBe(closesAt);
        pushed.GetProperty("label").GetString().ShouldBe("Lab 1");

        // A minute on, what the server has cached is a minute old: whoever reads it now gets it stamped now.
        Clock.Advance(TimeSpan.FromMinutes(1));
        await using var late = await GuestClient.ConnectAsync(Factory);
        var joined = await late.Connection.InvokeAsync<JsonElement>("JoinAudience", code);
        var picked = await early.Connection.InvokeAsync<JsonElement>("SetLanguage", code, "en");
        foreach (var message in new[] { joined, picked })
        {
            received.Add(message.GetRawText());
            var countdown = message.GetProperty("countdown");
            ClosesAtOf(countdown).ShouldBe(closesAt);
            countdown.GetProperty("clock").GetProperty("now").GetInt64().ShouldBe(Now, message.GetRawText());
        }

        // The presenter's connection drops while it runs, and the same window comes back.
        await presenter.DisposeAsync();
        Clock.Advance(TimeSpan.FromSeconds(30));
        await using var back = await PresentationStates.ConnectAsync(Factory, TestUser.Sam);
        var rejoined = (await back.JoinAsync(deck, "k-1")).GetProperty("state").GetProperty("countdown");
        rejoined.GetProperty("key").GetString().ShouldBe(key);
        rejoined.GetProperty("state").GetString().ShouldBe("running");
        ClosesAtOf(rejoined).ShouldBe(closesAt);

        var left = (5 * MINUTE) - 90_000;
        var paused = (await back.SetCountdownAsync(deck, "pause", key)).GetProperty("countdown");
        paused.GetProperty("leftMs").GetInt64().ShouldBe(left);
        foreach (var guest in new[] { early, late })
        {
            var seen = await NextCountdownAsync(guest, "paused", received);
            seen.GetProperty("leftMs").GetInt64().ShouldBe(left);
        }

        var added = (await back.SetCountdownAsync(deck, "add", key)).GetProperty("countdown");
        added.GetProperty("leftMs").GetInt64().ShouldBe(left + MINUTE);
        foreach (var guest in new[] { early, late })
        {
            var seen = await NextCountdownAsync(guest, "paused", received);
            seen.GetProperty("leftMs").GetInt64().ShouldBe(left + MINUTE);
            seen.GetProperty("limitMs").GetInt64().ShouldBe(added.GetProperty("limitMs").GetInt64());
        }

        var cleared = await back.SetCountdownAsync(deck, "clear", key);
        cleared.TryGetProperty("countdown", out _).ShouldBeFalse(cleared.GetRawText());
        foreach (var guest in new[] { early, late })
        {
            var state = await NextStateAsync(guest, received);
            state.TryGetProperty("countdown", out _).ShouldBeFalse(state.GetRawText());
        }

        foreach (var message in received)
        {
            message.ShouldNotContain(key, Case.Insensitive);
            message.ShouldNotContain(Guid.Parse(key).ToString("D"), Case.Insensitive);
            message.ShouldNotContain("\"key\"");
        }
    }

    private long Now => Clock.GetUtcNow().ToUnixTimeMilliseconds();

    private static long ClosesAtOf(JsonElement countdown) => countdown.GetProperty("clock").GetProperty("closesAt").GetInt64();

    private async Task<string> DeckWithATimerAsync()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await PresentingSeed.CreateDeckAsync(agent);
        var (isError, json) = await agent.CallToolAsync("add_slide", new
        {
            deck,
            layout = "bullets",
            slots = new { headline = "Write the check before the agent runs", items = new[] { "Name the check", "Run it first" } },
            timer = new { minutes = 5, label = "Lab 1" },
        });
        isError.ShouldBeFalse(json.ToString());
        return deck;
    }

    private async Task<string> GoLiveAsync(string deck)
    {
        var response = await Client.PostAsync($"/api/decks/{deck}/live", null);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("code").GetString()!;
    }

    // The next audienceState the guest receives. Every frame read on the way is kept for the check on what guests are told.
    private static async Task<JsonElement> NextStateAsync(GuestClient guest, List<string> received)
    {
        while (true)
        {
            var frame = await guest.NextAudienceAsync();
            received.Add(frame.GetRawText());
            if (frame.GetProperty("type").GetString() == "audienceState")
            {
                return frame;
            }
        }
    }

    // The countdown of the next audienceState that has one in this state.
    private static async Task<JsonElement> NextCountdownAsync(GuestClient guest, string state, List<string> received)
    {
        while (true)
        {
            var frame = await NextStateAsync(guest, received);
            if (frame.TryGetProperty("countdown", out var countdown) && countdown.GetProperty("state").GetString() == state)
            {
                return countdown;
            }
        }
    }
}
