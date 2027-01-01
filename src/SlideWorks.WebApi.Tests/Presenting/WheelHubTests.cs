using System.Text.Json;
using Microsoft.AspNetCore.SignalR;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Presenting;

// SW-623 C4 over real HubConnections against the real registry: who SetWheel refuses and which requests it reads.
[TestFixture]
[CancelAfter(30000)]
public class WheelHubTests : ApiTestFixture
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
    public async Task SetWheel_WhenTheConnectionHasNotJoined_ShouldBeRefused()
    {
        var deck = await OwnDeckAsync();
        var owner = await ConnectAsync();

        var refused = await Should.ThrowAsync<HubException>(() => owner.SetWheelAsync(deck, Spin()));

        refused.Message.ShouldContain(DeckHub.NOT_PRESENTING);
    }

    [Test]
    public async Task SetWheel_WhenPhoneWithoutControl_ShouldBeRefused()
    {
        var deck = await OwnDeckAsync();
        var holder = await ConnectAsync();
        await holder.JoinAsync(deck, "k-1", "phone");
        var other = await ConnectAsync();
        await other.JoinAsync(deck, "k-2", "phone");

        var refused = await Should.ThrowAsync<HubException>(() => other.SetWheelAsync(deck, Spin()));

        refused.Message.ShouldContain(DeckHub.NOT_IN_CONTROL);
    }

    [TestCase("""{"command":"spin","key":"k"}""")]
    [TestCase("""{"command":"keepIn","key":"k","index":null}""")]
    [TestCase("""{"command":"takeOff","key":"k","index":1}""")]
    [TestCase("""{"command":"putBack","key":"k","index":0}""")]
    [TestCase("""{"command":"reset","key":"k"}""")]
    public async Task SetWheel_WhenSentAsJson_ShouldReadEveryCommand(string request)
    {
        var deck = await OwnDeckAsync();
        var owner = await ConnectAsync();
        var joined = (await owner.JoinAsync(deck, "k-1")).GetProperty("state");

        var state = await owner.SetWheelAsync(deck, JsonSerializer.Deserialize<JsonElement>(request));

        state.GetProperty("seq").GetInt64().ShouldBe(joined.GetProperty("seq").GetInt64());
        state.TryGetProperty("wheel", out _).ShouldBeFalse();
    }

    [TestCase("""{"key":"k"}""")]
    [TestCase("""{"command":null,"key":"k"}""")]
    [TestCase("""{"command":"whirl","key":"k"}""")]
    [TestCase("""{"command":0,"key":"k"}""")]
    [TestCase("""{"command":"0","key":"k"}""")]
    public async Task SetWheel_WhenTheCommandIsNoCommand_ShouldBeRefused(string request)
    {
        var deck = await OwnDeckAsync();
        var owner = await ConnectAsync();
        await owner.JoinAsync(deck, "k-1");
        // The same connection is heard with a good request, so the refusal is the request's.
        await owner.SetWheelAsync(deck, Spin());

        var refused = await Should.ThrowAsync<HubException>(() => owner.SetWheelAsync(deck, JsonSerializer.Deserialize<JsonElement>(request)));

        refused.Message.ShouldContain("SetWheel");
    }

    private static object Spin() => new { command = "spin", key = KEY };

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
