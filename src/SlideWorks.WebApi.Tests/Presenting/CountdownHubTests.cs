using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Presenting;

// SW-614 C4 over real HubConnections against the real registry: who SetCountdown refuses, and what written before the
// countdown existed still works.
[TestFixture]
[CancelAfter(30000)]
public class CountdownHubTests : ApiTestFixture
{
    private const string KEY = "8f14e45fceea467a9d2b1c3d4e5f6a7b";

    private readonly List<PresentationStates> _connections = [];

    [TearDown]
    public async Task DisconnectAsync()
    {
        foreach (var connection in _connections)
        {
            await connection.DisposeAsync();
        }
        _connections.Clear();
    }

    [Test]
    public async Task SetCountdown_WhenNotJoined_ShouldRefuse()
    {
        var deck = await OwnDeckAsync();
        var owner = await ConnectAsync();

        var refused = await Should.ThrowAsync<HubException>(() => SetCountdownAsync(owner, deck));

        refused.Message.ShouldContain(DeckHub.NOT_PRESENTING);
    }

    [Test]
    public async Task SetCountdown_WhenPhoneWithoutControl_ShouldRefuse()
    {
        var deck = await OwnDeckAsync();
        var holder = await ConnectAsync();
        await holder.JoinAsync(deck, "k-1", "phone");
        var other = await ConnectAsync();
        await other.JoinAsync(deck, "k-2", "phone");

        var refused = await Should.ThrowAsync<HubException>(() => SetCountdownAsync(other, deck));

        refused.Message.ShouldContain(DeckHub.NOT_IN_CONTROL);
    }

    [Test]
    public async Task SetCountdown_WhenJoined_ShouldReturnTheStateUnchanged()
    {
        var deck = await OwnDeckAsync();
        var owner = await ConnectAsync();
        var joined = (await owner.JoinAsync(deck, "k-1")).GetProperty("state");

        var state = await SetCountdownAsync(owner, deck);

        state.GetProperty("seq").GetInt64().ShouldBe(joined.GetProperty("seq").GetInt64());
        state.TryGetProperty("countdown", out _).ShouldBeFalse();
    }

    [Test]
    public async Task JoinPresentation_WhenResumeHasNoCountdown_ShouldStartAtResume()
    {
        var deck = await OwnDeckAsync();
        var owner = await ConnectAsync();
        var resume = new { slide = 2, step = 0, black = false, skipDeepDives = false, timer = new { state = "paused", elapsedMs = 5000 } };

        var joined = await owner.JoinAsync(deck, "k-1", resume: resume);

        joined.GetProperty("state").GetProperty("slide").GetInt32().ShouldBe(2);
    }

    [Test]
    public async Task JoinPresentation_WhenResumeHasACountdown_ShouldBeAccepted()
    {
        var deck = await OwnDeckAsync();
        var owner = await ConnectAsync();
        var countdown = new { key = KEY, state = "running", limitMs = 1500000, setMs = 1500000, warnMs = 60000, label = "Lab 1", chime = false, leftMs = 1000 };
        var resume = new { slide = 2, step = 0, black = false, skipDeepDives = false, timer = new { state = "paused", elapsedMs = 5000 }, countdown };

        var joined = await owner.JoinAsync(deck, "k-1", resume: resume);

        joined.GetProperty("state").GetProperty("slide").GetInt32().ShouldBe(2);
    }

    [Test]
    public async Task JoinPresentation_WhenStoredStateHasNoCountdownFields_ShouldStillLoadIt()
    {
        var deck = await OwnDeckAsync();
        var first = await ConnectAsync();
        await first.JoinAsync(deck, "k-1");
        await first.UpdateAsync(deck, 2, 0);
        var store = Factory.Services.GetRequiredService<ILiveStore>();
        var stored = (await store.GetAsync<JsonElement>(LiveKeys.Present(deck)))!;
        var old = JsonNode.Parse(stored.Value.GetRawText())!.AsObject();
        old.Remove("countdownUsed").ShouldBeTrue();
        old.Remove("countdown");
        (await store.CompareAndSetAsync(LiveKeys.Present(deck), stored.Version, JsonSerializer.SerializeToElement(old), LiveKeys.AreaTtl)).ShouldBeTrue();

        var second = await ConnectAsync();
        var joined = await second.JoinAsync(deck, "k-2");

        joined.GetProperty("state").GetProperty("slide").GetInt32().ShouldBe(2);
    }

    private static Task<JsonElement> SetCountdownAsync(PresentationStates connection, string deck)
        => connection.Connection.InvokeAsync<JsonElement>("SetCountdown", deck, new { command = "start", key = KEY });

    private async Task<string> OwnDeckAsync()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        return await PresentingSeed.CreateDeckAsync(agent);
    }

    private async Task<PresentationStates> ConnectAsync()
    {
        var connection = await PresentationStates.ConnectAsync(Factory, TestUser.Sam);
        _connections.Add(connection);
        return connection;
    }
}
