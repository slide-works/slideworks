using System.Text.Json;
using System.Text.RegularExpressions;
using ModelContextProtocol.Client;
using ModelContextProtocol.Protocol;
using SlideWorks.AcceptanceTests.Pages;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.AcceptanceTests.Journeys;

// SW-1405: Sam writes a playbook in the app, his agent reads it by short name, the agent changes it while his editor is
// still open (the save shows the conflict card and he reloads theirs), and he deletes it. No deck is made here.
public class Sw1405PlaybookOwnerJourneyTests : AcceptanceTest
{
    [Test]
    public async Task OwnerJourney_WhenPersonWritesAndAgentReads_ShouldRoundTrip()
    {
        var suffix = Guid.NewGuid().ToString("N")[..8];
        var name = $"Sprint review {suffix}";
        var shortName = $"sprint-review-{suffix}";
        await SignIn.AsAsync(Page, TestUser.Sam);

        await Page.GotoAsync(PlaybookEditorPage.NEW_PATH);
        var editor = new PlaybookEditorPage(Page);
        await Expect(editor.Form).ToBeVisibleAsync();
        await editor.Name.FillAsync(name);
        await editor.ShortName.FillAsync(shortName);
        await editor.Purpose.FillAsync("A sprint review deck for the team.");
        await editor.Template.SelectOptionAsync("talk");
        await editor.Prompt.FillAsync("Use the ShipLean MCP to read the sprint, then build one slide per finished story.");
        await editor.FillInputAsync(1, "sprint", "Which sprint", "Sprint 12", required: true);
        await editor.FillInputAsync(2, "audience", "Who is in the room", "The whole team", required: false);
        await editor.Save.ClickAsync();
        await Expect(Page).ToHaveURLAsync(PlaybookEditorPage.SavedUrl());
        var id = PlaybookEditorPage.SavedUrl().Match(Page.Url).Groups["id"].Value;
        await Expect(editor.Header).ToContainTextAsync(name);

        await using var agent = await AgentSeed.ConnectAsync(TestUser.Sam);
        var (read, brief) = await ReadAsync(agent, shortName);
        var playbook = read.GetProperty("playbook");
        playbook.GetProperty("id").GetString().ShouldBe(id);
        playbook.GetProperty("name").GetString().ShouldBe(name);
        playbook.GetProperty("source").GetString().ShouldBe("yours");
        playbook.GetProperty("template").GetProperty("ref").GetString().ShouldBe("talk");
        playbook.GetProperty("inputs").EnumerateArray().Select(i => i.GetProperty("name").GetString()).ShouldBe(["sprint", "audience"]);
        brief.ShouldContain("create_deck with template \"talk\"");
        brief.ShouldContain("Use the ShipLean MCP to read the sprint");

        var updated = await AgentSeed.CallAsync(agent, "update_playbook", new() { ["playbook"] = shortName, ["purpose"] = "Changed by the agent." });
        updated.GetProperty("playbook").GetString().ShouldBe(id);

        await editor.Prompt.FillAsync("Edited by Sam after the agent changed the purpose.");
        await editor.Save.ClickAsync();
        await Expect(editor.ConflictCard).ToBeVisibleAsync();
        await editor.ReloadTheirs.ClickAsync();
        await Expect(editor.ConflictCard).ToHaveCountAsync(0);
        await Expect(editor.Purpose).ToHaveValueAsync("Changed by the agent.");

        await editor.More.ClickAsync();
        await editor.DeleteItem.ClickAsync();
        await Expect(editor.DeleteDialog).ToBeVisibleAsync();
        await editor.DeleteConfirm.ClickAsync();
        await Expect(Page).ToHaveURLAsync(new Regex("/playbooks$"));
        await Expect(new PlaybooksPage(Page).Root).ToBeVisibleAsync();

        var listed = await AgentSeed.CallAsync(agent, "list_playbooks", []);
        listed.GetProperty("playbooks").EnumerateArray().Select(p => p.GetProperty("id").GetString()).ShouldNotContain(id);
    }

    // get_playbook's structured content, and the Markdown brief in its text content.
    private static async Task<(JsonElement Read, string Brief)> ReadAsync(McpClient agent, string playbook)
    {
        var result = await agent.CallToolAsync("get_playbook", new Dictionary<string, object?> { ["playbook"] = playbook });
        var text = string.Concat(result.Content.OfType<TextContentBlock>().Select(block => block.Text));
        (result.IsError ?? false).ShouldBeFalse($"get_playbook failed: {text}");
        return (result.StructuredContent.ShouldNotBeNull(text), text);
    }
}
