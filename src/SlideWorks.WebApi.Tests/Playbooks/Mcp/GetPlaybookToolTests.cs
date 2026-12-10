using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.Playbooks;
using SlideWorks.WebApi.Features.Playbooks.Mcp;
using SlideWorks.WebApi.Features.Playbooks.Views;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Playbooks.Mcp;

// get_playbook over the wire against FakePlaybooks: the brief text, the structured content without the prompt, the
// candidates, and the PlaybookRead event the Measure counts. The app and its fake are shared by the fixture, so a test that
// changes an answer puts it back.
[TestFixture]
[CancelAfter(60000)]
public class GetPlaybookToolTests : ApiTestFixture
{
    private CapturingLoggerProvider? _logs;

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        FakePlaybooks.Register(services);
        _logs = CapturingLoggerProvider.Replace<GetPlaybookTool>(services);
    };

    private FakePlaybooks Playbooks => Factory.Services.GetRequiredService<FakePlaybooks>();

    [Test]
    public async Task GetPlaybook_WhenShortNameAmbiguous_ShouldReturnCandidatesOnWire()
    {
        var shared = Playbooks.List.Shared[0];
        var mine = Playbooks.List.Mine[0];
        var before = Playbooks.Resolution;
        Playbooks.Resolution = new PlaybookResolution(null, [mine, shared]);
        try
        {
            var result = await CallAsync("""{"playbook":"board-update"}""");

            var structured = Structured(result);
            structured.EnumerateObject().Select(p => p.Name).ShouldBe(["candidates"]);
            var candidates = structured.GetProperty("candidates");
            candidates.GetArrayLength().ShouldBe(2);
            candidates[0].GetProperty("id").GetString().ShouldBe(mine.Id);
            candidates[0].GetProperty("owner").ValueKind.ShouldBe(JsonValueKind.Null);
            candidates[1].GetProperty("owner").GetString().ShouldBe(shared.Owner);
            var text = McpWire.TextOf(result);
            text.ShouldContain("Ask the person which one they mean");
            text.ShouldContain($"- {mine.Id}: {mine.Name} (yours)");
            text.ShouldContain($"- {shared.Id}: {shared.Name} (shared by {shared.Owner})");
            // This check relies on the two sample ids differing from every other test's id: the logger is shared by the fixture.
            _logs!.Lines.ShouldNotContain(line => line.Contains("PlaybookRead") && (line.Contains(mine.Id) || line.Contains(shared.Id)));
        }
        finally
        {
            Playbooks.Resolution = before;
        }
    }

    [TestCase(null, "yours")]
    [TestCase("Sam Rivera", "shared")]
    public async Task GetPlaybook_WhenRead_ShouldLogPlaybookReadWithSource(string? owner, string source)
    {
        var id = "pbk_logread" + source;
        var before = Playbooks.Editor;
        Playbooks.Editor = before with { Id = id, Owner = owner };
        try
        {
            var result = await CallAsync($$"""{"playbook":"{{id}}"}""");

            Structured(result).GetProperty("playbook").GetProperty("source").GetString().ShouldBe(source);
            _logs!.Lines.Where(line => line.Contains(id)).ShouldBe([$"{typeof(GetPlaybookTool).FullName}: PlaybookRead {id} {source}"]);
        }
        finally
        {
            Playbooks.Editor = before;
        }
    }

    [Test]
    public async Task GetPlaybook_WhenCalled_ShouldKeepPromptOutOfStructuredContent()
    {
        var prompt = Playbooks.Editor.Prompt;

        var result = await CallAsync("""{"playbook":"sprint-review"}""");

        var structured = Structured(result);
        structured.GetRawText().ShouldNotContain("Stakeholders who weren't in the sprint");
        structured.GetProperty("playbook").TryGetProperty("prompt", out _).ShouldBeFalse();
        structured.GetProperty("steps").GetArrayLength().ShouldBe(6);
        var text = McpWire.TextOf(result);
        text.ShouldContain("## How to run it");
        text.ShouldEndWith("## Prompt\n\n" + prompt + "\n");
        structured.GetProperty("playbook").GetProperty("template").GetProperty("usable").GetBoolean().ShouldBeFalse();
    }

    private async Task<JsonElement> CallAsync(string argumentsJson)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam, "Claude");
        return await McpWire.CallToolAsync(Factory, agent.Tokens.AccessToken, "get_playbook", argumentsJson);
    }

    private static JsonElement Structured(JsonElement result)
    {
        (result.TryGetProperty("isError", out var flag) && flag.GetBoolean()).ShouldBeFalse(result.GetRawText());
        return result.GetProperty("structuredContent");
    }
}
