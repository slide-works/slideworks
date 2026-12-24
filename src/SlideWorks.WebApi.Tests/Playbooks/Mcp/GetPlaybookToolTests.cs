using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.Pages;
using SlideWorks.WebApi.Features.Playbooks;
using SlideWorks.WebApi.Features.Playbooks.Data;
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
        FakePlaybookParts.Register(services);
        _logs = CapturingLoggerProvider.Replace<GetPlaybookTool>(services);
    };

    private FakePlaybookParts Parts => Factory.Services.GetRequiredService<FakePlaybookParts>();

    private PlaybookEditorView _editor = null!;

    [SetUp]
    public void RememberSharedAnswers() => _editor = Playbooks.Editor;

    [TearDown]
    public void PutSharedAnswersBack()
    {
        Playbooks.Editor = _editor;
        Parts.Resolved = null;
    }

    // Seeds a public playbook owned by `owner` (the access rule finds its row) and makes the fake answer it. The view's owner
    // name stays the sample's unless a test gives one.
    private async Task<string> UsePlaybookAsync(TestUser owner, string shortName, string? viewOwner = "Sam Rivera")
    {
        var id = await PlaybookRowSeed.PlaybookAsync(Factory, owner, shortName, visibility: Visibility.Public);
        Playbooks.Editor = _editor with { Id = id, Owner = viewOwner, Source = viewOwner is null ? "yours" : "public" };
        return id;
    }

    private async Task<Guid> UserIdAsync(TestUser person)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return (await TestPeople.SignInAsync(scope.ServiceProvider, person)).Id;
    }

    private static ResolvedPart Page(Guid owner, string ownerName, string shortName)
        => new(PlaybookPartKind.Page, "pg_" + shortName, shortName, shortName, owner, ownerName, Visibility.Public, 1, "Text of " + shortName, null);

    private FakePlaybooks Playbooks => Factory.Services.GetRequiredService<FakePlaybooks>();

    [Test]
    public async Task GetPlaybook_WhenShortNameAmbiguous_ShouldReturnCandidatesOnWire()
    {
        var shared = Playbooks.List.Public[0];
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

    [TestCase(true, "yours", null)]
    [TestCase(false, "public", "Alex Chen")]
    public async Task GetPlaybook_WhenRead_ShouldLogPlaybookReadWithSource(bool callerOwns, string source, string? viewOwner)
    {
        var owner = callerOwns ? TestUser.Sam : TestUser.Alex;
        var id = await UsePlaybookAsync(owner, "log-" + source, viewOwner);
        var (alex, mira) = (await UserIdAsync(TestUser.Alex), await UserIdAsync(TestUser.Mira));
        Parts.Resolved = [Page(alex, "Alex Chen", "alex-page"), Page(mira, "Mira Okafor", "mira-page")];

        var result = await CallAsync($$"""{"playbook":"{{id}}"}""");

        Structured(result).GetProperty("playbook").GetProperty("source").GetString().ShouldBe(source);
        // Sam's playbook uses two pages that aren't his; Alex's uses his own and Mira's.
        var others = callerOwns ? 2 : 1;
        _logs!.Lines.Where(line => line.Contains(id)).ShouldBe([$"{typeof(GetPlaybookTool).FullName}: PlaybookRead {id} {source} {others}"]);
    }

    [Test]
    public async Task GetPlaybook_WhenCalled_ShouldKeepPromptOutOfStructuredContent()
    {
        await UsePlaybookAsync(TestUser.Alex, "seed-whencalledshouldk");
        var prompt = Playbooks.Editor.Prompt;

        var result = await CallAsync("""{"playbook":"sprint-review"}""");

        var structured = Structured(result);
        structured.GetRawText().ShouldNotContain("Stakeholders who weren't in the sprint");
        structured.GetProperty("playbook").TryGetProperty("prompt", out _).ShouldBeFalse();
        structured.GetProperty("steps").GetArrayLength().ShouldBe(7);
        var text = McpWire.TextOf(result);
        text.ShouldContain("## How to run it");
        // The prompt is now the parts joined (SW-1430 C4); the own text is inside it.
        text.ShouldEndWith("## Prompt\n\n" + PromptJoin.From(FakePlaybookParts.SampleResolved()) + "\n");
        text.ShouldContain(prompt);
        structured.GetProperty("playbook").GetProperty("template").GetProperty("usable").GetBoolean().ShouldBeFalse();
    }

    [Test]
    public async Task GetPlaybook_WhenPartMissing_ShouldTellTheAgentToSaySo()
    {
        await UsePlaybookAsync(TestUser.Alex, "seed-whenpartmissingsh");
        var result = await CallAsync("""{"playbook":"sprint-review"}""");

        var text = McpWire.TextOf(result);
        text.ShouldContain("This part is missing: its owner made the page private on 16 Dec 2026.");
        text.ShouldContain("tell the person at the end that part 4 (Stakeholder voice) was skipped");
        Structured(result).GetProperty("playbook").GetProperty("parts")[3].GetProperty("missing").GetProperty("why").GetString().ShouldBe("private");
    }

    [Test]
    public async Task GetPlaybook_WhenRead_ShouldListPartsWithoutTextInStructuredContent()
    {
        await UsePlaybookAsync(TestUser.Alex, "seed-whenreadshouldlis");
        var result = await CallAsync("""{"playbook":"sprint-review"}""");

        var playbook = Structured(result).GetProperty("playbook");
        var parts = playbook.GetProperty("parts");
        parts.EnumerateArray().Select(p => p.GetProperty("kind").GetString()).ShouldBe(["page", "page", "prompt", "page"]);
        parts[0].GetProperty("shortName").GetString().ShouldBe("shiplean-sprint-data");
        playbook.GetProperty("visibility").GetString().ShouldBe("public");
        var raw = Structured(result).GetRawText();
        raw.ShouldNotContain(FakePlaybookParts.HOUSE_TEXT[..30]);
        raw.ShouldNotContain("\"text\"");
        McpWire.TextOf(result).ShouldContain(FakePlaybookParts.HOUSE_TEXT);
    }

    [Test]
    public async Task GetPlaybook_WhenOthersPageJoined_ShouldLogOthersPages()
    {
        var id = await UsePlaybookAsync(TestUser.Alex, "log-others", "Alex Chen");
        var (alex, mira) = (await UserIdAsync(TestUser.Alex), await UserIdAsync(TestUser.Mira));
        Parts.Resolved = [Page(alex, "Alex Chen", "own-page"), Page(mira, "Mira Okafor", "others-page"), new ResolvedPart(PlaybookPartKind.Page, "pg_gone", "gone-page", "Gone page", null, "Mira Okafor", null, null, null, new ResolvedPartMissing("private", "16 Dec 2026"))];

        await CallAsync($$"""{"playbook":"{{id}}"}""");

        // His own page and the missing one don't count; Mira's does.
        _logs!.Lines.Where(line => line.Contains(id)).ShouldBe([$"{typeof(GetPlaybookTool).FullName}: PlaybookRead {id} public 1"]);
    }

    [Test]
    public async Task GetPlaybook_WhenPageOwnerSharesTheOwnersDisplayName_ShouldStillCountItAsOthers()
    {
        var id = await UsePlaybookAsync(TestUser.Alex, "log-twin", "Alex Chen");
        var mira = await UserIdAsync(TestUser.Mira);
        Parts.Resolved = [Page(mira, "Alex Chen", "twin-page")];

        await CallAsync($$"""{"playbook":"{{id}}"}""");

        _logs!.Lines.Where(line => line.Contains(id)).ShouldBe([$"{typeof(GetPlaybookTool).FullName}: PlaybookRead {id} public 1"]);
    }

    [Test]
    public async Task GetPlaybook_WhenPublicPlaybookOfOthers_ShouldSaySourcePublic()
    {
        await UsePlaybookAsync(TestUser.Alex, "seed-whenpublicplaybook");
        var result = await CallAsync("""{"playbook":"sprint-review"}""");

        Structured(result).GetProperty("playbook").GetProperty("source").GetString().ShouldBe("public");
        McpWire.TextOf(result).ShouldContain("By Sam Rivera, public.");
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
