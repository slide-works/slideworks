using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.Playbooks;
using SlideWorks.WebApi.Features.Playbooks.Views;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Playbooks.Mcp;

// create_playbook, update_playbook and delete_playbook over the wire against FakePlaybooks: the arguments the store
// receives (an omitted template is null, an empty one is ""), the refusal texts, and a short name that names two playbooks.
// The app and its fake are shared by the fixture, so every test that refuses or changes an answer puts it back.
[TestFixture]
[CancelAfter(60000)]
public class PlaybookWriteToolsTests : ApiTestFixture
{
    protected override Action<IServiceCollection>? ConfigureTestServices => FakePlaybooks.Register;

    private FakePlaybooks Playbooks => Factory.Services.GetRequiredService<FakePlaybooks>();

    [Test]
    public async Task CreatePlaybook_WhenCalledOnWire_ShouldPassInputsArray()
    {
        const string ARGS = """
            {"name":"Wire sprint","shortName":"wire-sprint","purpose":"For the team","prompt":"Pull the sprint.",
             "inputs":[{"name":"sprint","description":"Which sprint","required":true,"example":"Sprint 12"},
                       {"name":"quarter","description":"Which quarter","required":false,"example":"Q4"}]}
            """;

        var result = await CallAsync("create_playbook", ARGS);

        var write = Playbooks.LastWrite.ShouldNotBeNull();
        write.ShortName.ShouldBe("wire-sprint");
        write.Template.ShouldBeNull();
        write.Inputs.Select(i => (i.Name, i.Required, i.Example)).ShouldBe([("sprint", true, "Sprint 12"), ("quarter", false, "Q4")]);
        var structured = result.GetProperty("structuredContent");
        structured.GetProperty("playbook").GetString().ShouldBe(Playbooks.Editor.Id);
        structured.GetProperty("revision").GetInt64().ShouldBe(Playbooks.Editor.Revision);
        structured.GetProperty("url").GetString().ShouldEndWith($"/playbooks/{Playbooks.Editor.Id}");
    }

    [Test]
    public async Task UpdatePlaybook_WhenTemplateEmpty_ShouldClear()
    {
        await CallAsync("update_playbook", """{"playbook":"pbk_sample","template":""}""");

        var patch = Playbooks.LastPatch.ShouldNotBeNull();
        patch.Template.ShouldBe("");
        patch.Name.ShouldBeNull();
        patch.Inputs.ShouldBeNull();
    }

    [Test]
    public async Task UpdatePlaybook_WhenTemplateOmitted_ShouldKeep()
    {
        await CallAsync("update_playbook", """{"playbook":"pbk_sample","name":"Renamed"}""");

        var patch = Playbooks.LastPatch.ShouldNotBeNull();
        patch.Template.ShouldBeNull();
        patch.Name.ShouldBe("Renamed");
        Playbooks.LastRevision.ShouldBeNull();
    }

    [Test]
    public async Task UpdatePlaybook_WhenShortName_ShouldUpdateTheResolvedId()
    {
        await CallAsync("update_playbook", """{"playbook":"board-update","purpose":"New"}""");

        Playbooks.LastIds["Update"].ShouldBe(Playbooks.Editor.Id);
        Playbooks.LastIds["Resolve"].ShouldBe("board-update");
    }

    [Test]
    public async Task UpdatePlaybook_WhenShortNameAmbiguous_ShouldRefuseWithCandidates()
    {
        var mine = Playbooks.List.Mine[0];
        var shared = Playbooks.List.Shared[0];
        var before = Playbooks.Resolution;
        var updatesBefore = Playbooks.Calls().Count(c => c.StartsWith("Update "));
        Playbooks.Resolution = new PlaybookResolution(null, [mine, shared]);
        try
        {
            var result = await CallAsync("update_playbook", """{"playbook":"ambiguous-update","purpose":"New"}""");

            IsError(result).ShouldBeTrue();
            var text = McpWire.TextOf(result);
            text.ShouldContain("Ask the person which one they mean");
            text.ShouldContain($"- {mine.Id}: {mine.Name} (yours)");
            text.ShouldContain($"- {shared.Id}: {shared.Name} (shared by {shared.Owner})");
            Playbooks.Calls().Count(c => c.StartsWith("Update ")).ShouldBe(updatesBefore);
        }
        finally
        {
            Playbooks.Resolution = before;
        }
    }

    [Test]
    public async Task UpdatePlaybook_WhenStale_ShouldReturnToolErrorRevisionStale()
    {
        Playbooks.Refuse(new PlaybookRefusedException(PlaybookErrorCodes.REVISION_STALE, null, "This playbook changed after you opened it."));
        try
        {
            var result = await CallAsync("update_playbook", """{"playbook":"pbk_sample","name":"X","revision":1}""");

            IsError(result).ShouldBeTrue();
            McpWire.TextOf(result).ShouldBe("revision_stale: This playbook changed after you opened it.");
        }
        finally
        {
            Playbooks.Refuse(null);
        }
    }

    [Test]
    public async Task UpdatePlaybook_WhenFieldInvalid_ShouldNameTheField()
    {
        Playbooks.Refuse(new PlaybookRefusedException(PlaybookErrorCodes.SHORT_NAME_TAKEN, "shortName", "You already have a playbook called board."));
        try
        {
            var result = await CallAsync("update_playbook", """{"playbook":"pbk_sample","shortName":"board"}""");

            McpWire.TextOf(result).ShouldBe("short_name_taken (shortName): You already have a playbook called board.");
        }
        finally
        {
            Playbooks.Refuse(null);
        }
    }

    [Test]
    public async Task DeletePlaybook_WhenOwner_ShouldAnswerDeleted()
    {
        var result = await CallAsync("delete_playbook", """{"playbook":"pbk_sample"}""");

        IsError(result).ShouldBeFalse();
        result.GetProperty("structuredContent").GetProperty("deleted").GetBoolean().ShouldBeTrue();
        Playbooks.LastIds["Delete"].ShouldBe(Playbooks.Editor.Id);
    }

    [Test]
    public async Task DeletePlaybook_WhenNotOwner_ShouldReturnToolError()
    {
        Playbooks.Refuse(new PlaybookRefusedException(PlaybookErrorCodes.NOT_OWNER, null, "Only the owner can change this playbook. Duplicate it to make your own copy."));
        try
        {
            var result = await CallAsync("delete_playbook", """{"playbook":"pbk_sample"}""");

            IsError(result).ShouldBeTrue();
            McpWire.TextOf(result).ShouldBe("not_owner: Only the owner can change this playbook. Duplicate it to make your own copy.");
        }
        finally
        {
            Playbooks.Refuse(null);
        }
    }

    private async Task<JsonElement> CallAsync(string tool, string argumentsJson)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam, "Claude");
        return await McpWire.CallToolAsync(Factory, agent.Tokens.AccessToken, tool, argumentsJson);
    }

    private static bool IsError(JsonElement result) => result.TryGetProperty("isError", out var flag) && flag.GetBoolean();
}
