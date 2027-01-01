using System.Net.Http.Json;
using System.Text.Json;
using SlideWorks.WebApi.Features.Usage;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Usage;

// SW-2307: what an agent's tool calls send to the collector. The package sends about 10 seconds after the first count
// waits and its clock can't be stepped from here, so one test follows one batch from start to end.
[TestFixture]
public class ToolCallCountTests : ApiTestFixture
{
    private static readonly TimeSpan LIMIT = TimeSpan.FromSeconds(40);

    private readonly StubCollector _collector = new();

    protected override Dictionary<string, string?> ExtraConfig => new() { [UsageSettings.COLLECTOR_KEY] = _collector.Url };

    [OneTimeTearDown]
    public async Task StopCollector() => await _collector.DisposeAsync();

    [Test]
    public async Task ToolCalls_WhenTheSwitchGoesOffAndOn_ShouldSendOnlyWhatWasCalledWhileOn()
    {
        using var ada = ClientFor(TestUser.Ada);
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        await SetAsync(ada, false);
        await agent.CallToolAsync("list_layouts");
        await SetAsync(ada, true);

        (await agent.CallToolAsync("list_decks")).IsError.ShouldBeFalse();
        // Refused by McpArgumentCheck, a later filter than the count.
        (await agent.CallToolAsync("create_deck", new { nonsense = 1 })).IsError.ShouldBeTrue();

        var sent = _collector.Batches.WhenAsync(batches => batches.Count > 0);
        (await Task.WhenAny(sent, Task.Delay(LIMIT))).ShouldBe(sent, "No batch reached the collector.");
        var batch = _collector.Batches.Items[0];
        batch.GetProperty("app").GetString().ShouldBe("SlideWorks");
        var events = batch.GetProperty("events").EnumerateArray().ToList();
        events.Select(call => (Text(call, "name"), Text(call, "outcome"))).ShouldBe([("list_decks", "ok"), ("create_deck", "error")]);
        // The id GET /api/me gives Sam's browser, so that a person and their agent count as one.
        using var sam = ClientFor(TestUser.Sam);
        var person = (await sam.GetFromJsonAsync<JsonElement>("/api/me")).GetProperty("usage").GetProperty("person").GetString();
        person.ShouldBe(agent.PresenterId.ToString());
        events.ShouldAllBe(call => Text(call, "person") == person && Text(call, "installation") == "localhost");
        batch.GetRawText().ShouldNotContain(TestUser.Sam.Email);
    }

    private static string? Text(JsonElement call, string name) => call.GetProperty(name).GetString();

    private static async Task SetAsync(HttpClient admin, bool on) =>
        (await admin.PutAsJsonAsync("/api/admin/usage", new { on })).EnsureSuccessStatusCode();
}
