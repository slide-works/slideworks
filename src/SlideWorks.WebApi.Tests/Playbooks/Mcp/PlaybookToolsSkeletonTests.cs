using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.Pages;
using SlideWorks.WebApi.Features.Playbooks;
using SlideWorks.WebApi.Features.Playbooks.Views;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Playbooks.Mcp;

// The five playbook tools mounted and answering the C4 shapes over FakePlaybooks, read as the wire carries them. The
// brief's wording is not asserted: PlaybookBrief is a stub until the brief task writes it. The fixture's app and its fake
// are shared, so a test that refuses or sets an answer puts it back.
[TestFixture]
[CancelAfter(60000)]
public class PlaybookToolsSkeletonTests : ApiTestFixture
{
    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        FakePlaybooks.Register(services);
        FakePlaybookParts.Register(services);
        FakePages.Register(services);
    };

    private FakePlaybooks Playbooks => Factory.Services.GetRequiredService<FakePlaybooks>();

    [Test]
    public async Task ListPlaybooks_WhenCalledOnWire_ShouldReturnObject()
    {
        var result = await CallAsync("list_playbooks", "{}");

        var structured = Structured(result);
        var first = structured.GetProperty("playbooks")[0];
        foreach (var key in new[] { "id", "shortName", "name", "purpose", "inputs", "template", "source", "owner" })
        {
            first.TryGetProperty(key, out _).ShouldBeTrue(key);
        }
        first.GetProperty("inputs")[0].GetProperty("required").ValueKind.ShouldBeOneOf(JsonValueKind.True, JsonValueKind.False);
        structured.GetProperty("playbooks").EnumerateArray().Select(p => p.GetProperty("source").GetString()).ShouldBeSubsetOf(["yours", "shared", "public"]);
    }

    [Test]
    public async Task GetPlaybook_WhenCalledOnWire_ShouldReturnObject()
    {
        var before = Playbooks.Editor;
        Playbooks.Editor = before with { Id = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Alex, "skeleton-wire", visibility: Visibility.Public) };
        try
        {
            var result = await CallAsync("get_playbook", """{"playbook":"sprint-review"}""");

            var structured = Structured(result);
            var playbook = structured.GetProperty("playbook");
            foreach (var key in new[] { "id", "shortName", "name", "purpose", "revision", "source", "owner", "template", "inputs" })
            {
                playbook.TryGetProperty(key, out _).ShouldBeTrue(key);
            }
            playbook.TryGetProperty("prompt", out _).ShouldBeFalse();
            structured.GetProperty("steps").ValueKind.ShouldBe(JsonValueKind.Array);
            structured.GetProperty("url").GetString().ShouldEndWith("/playbooks/" + playbook.GetProperty("id").GetString());
            structured.TryGetProperty("candidates", out _).ShouldBeFalse();
            McpWire.TextOf(result).ShouldNotBeNullOrWhiteSpace();
        }
        finally
        {
            Playbooks.Editor = before;
        }
    }

    [Test]
    public async Task GetPlaybook_WhenShortNameIsAmbiguous_ShouldReturnCandidates()
    {
        var before = Playbooks.Resolution;
        Playbooks.Resolution = new PlaybookResolution(null, Playbooks.List.Mine.Concat(Playbooks.List.Public).Take(2).ToList());
        try
        {
            var result = await CallAsync("get_playbook", """{"playbook":"sprint-review"}""");

            var structured = Structured(result);
            structured.GetProperty("candidates").GetArrayLength().ShouldBe(2);
            structured.GetProperty("candidates")[0].TryGetProperty("owner", out _).ShouldBeTrue();
            structured.TryGetProperty("playbook", out _).ShouldBeFalse();
            McpWire.TextOf(result).ShouldContain("ask the person", Case.Insensitive);
        }
        finally
        {
            Playbooks.Resolution = before;
        }
    }

    [Test]
    public async Task GetPlaybook_WhenResolutionHasNeitherPlaybookNorCandidates_ShouldReportABugNotAnEmptyList()
    {
        var before = Playbooks.Resolution;
        Playbooks.Resolution = new PlaybookResolution(null, null);
        try
        {
            var result = await CallAsync("get_playbook", """{"playbook":"sprint-review"}""");

            result.GetProperty("isError").GetBoolean().ShouldBeTrue(result.GetRawText());
            McpWire.TextOf(result).ShouldBe("An error occurred invoking 'get_playbook'.");
            result.TryGetProperty("structuredContent", out _).ShouldBeFalse(result.GetRawText());
        }
        finally
        {
            Playbooks.Resolution = before;
        }
    }

    [Test]
    public async Task CreatePlaybook_WhenCalledOnWire_ShouldReturnObject()
    {
        var result = await CallAsync("create_playbook", """{"name":"N","shortName":"n","purpose":"P","prompt":"Do it.","inputs":[]}""");

        AssertWriteResult(Structured(result));
        Playbooks.LastWrite!.ShortName.ShouldBe("n");
    }

    [Test]
    public async Task UpdatePlaybook_WhenCalledOnWire_ShouldReturnObject()
    {
        var result = await CallAsync("update_playbook", """{"playbook":"pbk_wireupdate1","purpose":"Changed.","template":""}""");

        AssertWriteResult(Structured(result));
        Playbooks.LastPatch!.Purpose.ShouldBe("Changed.");
        Playbooks.LastPatch.Template.ShouldBe(string.Empty);
        Playbooks.LastRevision.ShouldBeNull();
    }

    [Test]
    public async Task DeletePlaybook_WhenCalledOnWire_ShouldReturnObject()
    {
        var result = await CallAsync("delete_playbook", """{"playbook":"pbk_wiredelete1"}""");

        Structured(result).GetProperty("deleted").GetBoolean().ShouldBeTrue();
        // delete_playbook resolves its argument first (SW-1419), so the fake deletes the id its resolution answered.
        Playbooks.LastIds["Resolve"].ShouldBe("pbk_wiredelete1");
        Playbooks.LastIds["Delete"].ShouldBe(Playbooks.Editor.Id);
    }

    [Test]
    public async Task Initialize_WhenAgentConnects_ShouldGetPlaybookInstructions()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);

        var response = await McpWire.SendAsync(Factory, agent.Tokens.AccessToken,
            """{"jsonrpc":"2.0","id":7,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"t","version":"1"}}}""");

        response.GetProperty("result").GetProperty("instructions").GetString().ShouldBe(
            "When the person asks you to use a playbook, or names a kind of deck they make often, call list_playbooks, then get_playbook, and follow its 'How to run it' steps. A page is a reusable prompt that can produce one or more slides. A playbook pulls pages together and points at a template. A template is the look and the allowed layouts. A deck is the result. Call try_page to try one page on its own.");
    }

    [Test]
    public async Task ListTools_WhenCreatePlaybookDescribed_ShouldPointToCreatePage()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);

        var tool = (await agent.Client.ListToolsAsync()).Single(t => t.Name == "create_playbook");

        tool.Description.ShouldContain("pulls pages and its own text together and points at a template");
        tool.Description.ShouldContain("If the person only needs one reusable prompt, use create_page instead.");
    }

    [TestCase(null, "revision_stale", "This playbook changed after you opened it.", "revision_stale: This playbook changed after you opened it.")]
    [TestCase("shortName", "short_name_taken", "You already have a playbook with that short name.", "short_name_taken (shortName): You already have a playbook with that short name.")]
    public async Task Refusal_WhenPlaybookRefused_ShouldWriteCodeFieldMessage(string? field, string code, string message, string expected)
    {
        Playbooks.Refuse(new PlaybookRefusedException(code, field, message));
        try
        {
            var result = await CallAsync("update_playbook", """{"playbook":"pbk_wirerefuse01","purpose":"X"}""");

            result.GetProperty("isError").GetBoolean().ShouldBeTrue();
            McpWire.TextOf(result).ShouldBe(expected);
        }
        finally
        {
            Playbooks.Refuse(null);
        }
    }

    private static void AssertWriteResult(JsonElement structured)
    {
        structured.GetProperty("playbook").GetString().ShouldNotBeNullOrEmpty();
        structured.GetProperty("revision").GetInt64().ShouldBeGreaterThan(0);
        structured.GetProperty("url").GetString()!.ShouldContain("/playbooks/");
    }

    private async Task<JsonElement> CallAsync(string tool, string argumentsJson)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam, "Claude");
        return await McpWire.CallToolAsync(Factory, agent.Tokens.AccessToken, tool, argumentsJson);
    }

    private static JsonElement Structured(JsonElement result)
    {
        (result.TryGetProperty("isError", out var flag) && flag.GetBoolean()).ShouldBeFalse(result.GetRawText());
        result.TryGetProperty("structuredContent", out var structured).ShouldBeTrue(result.GetRawText());
        structured.ValueKind.ShouldBe(JsonValueKind.Object);
        return structured;
    }
}
