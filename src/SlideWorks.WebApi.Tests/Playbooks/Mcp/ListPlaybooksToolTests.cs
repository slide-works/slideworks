using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Playbooks.Mcp;

// list_playbooks over the wire against FakePlaybooks.
[TestFixture]
[CancelAfter(60000)]
public class ListPlaybooksToolTests : ApiTestFixture
{
    protected override Action<IServiceCollection>? ConfigureTestServices => FakePlaybooks.Register;

    private FakePlaybooks Playbooks => Factory.Services.GetRequiredService<FakePlaybooks>();

    [Test]
    public async Task ListPlaybooks_WhenCalled_ShouldOmitPromptText()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam, "Claude");

        var result = await McpWire.CallToolAsync(Factory, agent.Tokens.AccessToken, "list_playbooks", "{}");

        var raw = result.GetProperty("structuredContent").GetRawText();
        raw.ShouldNotContain("prompt", Case.Insensitive);
        raw.ShouldNotContain("Stakeholders who weren't in the sprint");
        McpWire.TextOf(result).ShouldNotContain("Stakeholders who weren't in the sprint");
    }

    [Test]
    public async Task ListPlaybooks_WhenCalled_ShouldListMineSharedThenPublicWithTemplateRefAndInputNames()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam, "Claude");

        var result = await McpWire.CallToolAsync(Factory, agent.Tokens.AccessToken, "list_playbooks", "{}");

        var entries = result.GetProperty("structuredContent").GetProperty("playbooks").EnumerateArray().ToList();
        var expected = Playbooks.List.Mine.Concat(Playbooks.List.SharedWithMe).Concat(Playbooks.List.Public).ToList();
        entries.Select(e => e.GetProperty("id").GetString()).ShouldBe(expected.Select(r => r.Id));
        for (var i = 0; i < entries.Count; i++)
        {
            entries[i].GetProperty("template").GetString().ShouldBe(expected[i].Template?.Ref);
            entries[i].GetProperty("source").GetString().ShouldBe(expected[i].Source);
        }
        var inputs = entries[0].GetProperty("inputs").EnumerateArray().Select(i => (i.GetProperty("name").GetString()!, i.GetProperty("required").GetBoolean())).ToList();
        inputs.ShouldBe(Playbooks.Editor.Inputs.Select(i => (i.Name, i.Required)));
        Playbooks.Calls().Count(c => c.StartsWith("Get ", StringComparison.Ordinal)).ShouldBeGreaterThanOrEqualTo(expected.Count);
    }

    [Test]
    public async Task ListPlaybooks_WhenDescribed_ShouldSayPickByPurposeThenGet()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam, "Claude");
        var message = await McpWire.SendAsync(Factory, agent.Tokens.AccessToken, """{"jsonrpc":"2.0","id":7,"method":"tools/list","params":{}}""");

        var tool = message.GetProperty("result").GetProperty("tools").EnumerateArray().Single(t => t.GetProperty("name").GetString() == "list_playbooks");

        tool.GetProperty("description").GetString()!.ShouldContain("pick by purpose, then call get_playbook");
    }
}
