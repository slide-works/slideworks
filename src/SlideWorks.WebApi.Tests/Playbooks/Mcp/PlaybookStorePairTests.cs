using System.Net.Http.Json;
using System.Text.Json;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Playbooks.Mcp;

// The one real pair: the MCP tools and the app's routes over the real store, no fake. A playbook an agent creates is the
// one the agent reads back and the one the app shows, and an agent's save says who edited it and how.
[TestFixture]
[CancelAfter(60000)]
public class PlaybookStorePairTests : ApiTestFixture
{
    [Test]
    public async Task CreatePlaybook_ThenGetPlaybookAndRoute_ShouldAllShowTheSamePlaybook()
    {
        var shortName = "pair" + Guid.NewGuid().ToString("N")[..10];
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam, "Claude");
        var created = await McpWire.CallToolAsync(Factory, agent.Tokens.AccessToken, "create_playbook",
            $$"""{"name":"Pair playbook","shortName":"{{shortName}}","purpose":"Made over MCP","prompt":"Read the sprint, one slide per area.","inputs":[{"name":"sprint","description":"The sprint","required":true,"example":"Sprint 10"}],"template":"workshop"}""");
        created.TryGetProperty("isError", out _).ShouldBeFalse(created.GetRawText());
        var id = created.GetProperty("structuredContent").GetProperty("playbook").GetString()!;
        created.GetProperty("structuredContent").GetProperty("revision").GetInt64().ShouldBe(1);

        var got = await McpWire.CallToolAsync(Factory, agent.Tokens.AccessToken, "get_playbook", $$"""{"playbook":"{{shortName}}"}""");
        var route = await Client.GetFromJsonAsync<JsonElement>($"/api/playbooks/{id}");

        var playbook = got.GetProperty("structuredContent").GetProperty("playbook");
        playbook.GetProperty("id").GetString().ShouldBe(id);
        playbook.GetProperty("name").GetString().ShouldBe("Pair playbook");
        playbook.GetProperty("template").GetProperty("usable").GetBoolean().ShouldBeTrue();
        route.GetProperty("shortName").GetString().ShouldBe(shortName);
        route.GetProperty("prompt").GetString().ShouldBe("Read the sprint, one slide per area.");
        route.GetProperty("inputs")[0].GetProperty("name").GetString().ShouldBe("sprint");
        route.GetProperty("lastEdit").GetString().ShouldBe("just now, Claude via MCP");
        route.GetProperty("sharing").GetString().ShouldBe("private");
    }
}
