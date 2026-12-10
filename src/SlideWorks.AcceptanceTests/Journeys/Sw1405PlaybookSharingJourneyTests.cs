using System.Text.Json;
using ModelContextProtocol.Client;
using SlideWorks.AcceptanceTests.Pages;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.AcceptanceTests.Journeys;

// SW-1405: Sam shares a playbook whose template is private with Alex (Named). The share dialog warns, Sam shares the
// template too, and Alex finds the playbook under "Shared with you" (with no playbooks of his own, so the empty state
// shows above it), opens it read only and duplicates it. Mira opens a Link-shared playbook's /pb/{id} and adds it.
public class Sw1405PlaybookSharingJourneyTests : AcceptanceTest
{
    [Test]
    public async Task SharingJourney_WhenSharedWithNamedPerson_ShouldRunButNotEdit()
    {
        var suffix = Guid.NewGuid().ToString("N")[..8];
        var name = $"Quarterly update {suffix}";
        await SignIn.AsAsync(Page, TestUser.Sam);
        await using var agent = await AgentSeed.ConnectAsync(TestUser.Sam);
        var templateId = await PublishedTemplateAsync(agent, $"Studio {suffix}");
        var playbookId = await CreateAsync(agent, name, $"quarterly-{suffix}", templateId);

        await Page.GotoAsync(PlaybookEditorPage.PathOf(playbookId));
        var editor = new PlaybookEditorPage(Page);
        await Expect(editor.Form).ToBeVisibleAsync();
        await editor.Share.ClickAsync();
        var share = new PlaybookShareDialog(Page);
        await Expect(share.Root).ToBeVisibleAsync();
        await share.ChooseAsync("named");
        await share.AddEmailAsync(TestUser.Alex.Email);
        await Expect(share.Chips).ToHaveCountAsync(1);
        await Expect(share.TemplateWarning).ToBeVisibleAsync();
        await Expect(share.ShareTemplate).ToBeVisibleAsync();
        await share.ShareTemplate.ClickAsync();
        await Expect(share.TemplateWarning).ToHaveCountAsync(0);
        await share.Done.ClickAsync();
        await Expect(share.Root).ToHaveCountAsync(0);

        var templateSharing = await Eventually.ReadAsync(() => TemplateViewersAsync(Page, templateId), v => v.Contains(TestUser.Alex.Email));
        templateSharing.ShouldContain(TestUser.Alex.Email);

        await using var alexContext = await Browser.NewContextAsync(ContextOptions());
        var alexPage = await alexContext.NewPageAsync();
        await SignIn.AsAsync(alexPage, TestUser.Alex);
        var alexList = new PlaybooksPage(alexPage);
        await alexList.GotoAsync();
        // The mixed case: nothing of his own, one shared, so the empty state shows above "Shared with you".
        await Expect(alexList.GroupShared).ToBeVisibleAsync();
        await Expect(alexList.Row("shared", name)).ToHaveCountAsync(1);
        await Expect(alexList.Empty).ToBeVisibleAsync();
        await Expect(alexList.GroupMine).ToHaveCountAsync(0);
        (await ListedAsync(TestUser.Alex)).ShouldContain(playbookId);

        await PlaybooksPage.OpenOf(alexList.Row("shared", name)).ClickAsync();
        var alexEditor = new PlaybookEditorPage(alexPage);
        await Expect(alexEditor.ReadOnlyBanner).ToBeVisibleAsync();
        await Expect(alexEditor.Name).Not.ToBeEditableAsync();
        await Expect(alexEditor.Prompt).Not.ToBeEditableAsync();
        await Expect(alexEditor.Save).ToHaveCountAsync(0);

        await alexEditor.DuplicateToMine.ClickAsync();
        // The editor moves to the copy, which is Alex's own, so the read-only banner goes.
        await Expect(alexEditor.ReadOnlyBanner).ToHaveCountAsync(0);
        await Expect(alexPage).ToHaveURLAsync(PlaybookEditorPage.SavedUrl());
        PlaybookEditorPage.SavedUrl().Match(alexPage.Url).Groups["id"].Value.ShouldNotBe(playbookId);
        await Expect(alexEditor.Purpose).ToBeEditableAsync();
        await alexEditor.Purpose.FillAsync("Alex's own purpose.");
        var saved = await alexPage.RunAndWaitForResponseAsync(
            async () => await alexEditor.Save.ClickAsync(), r => r.Url.Contains("/api/playbooks/") && r.Request.Method == "PUT");
        saved.Status.ShouldBe(200);
        await alexPage.ReloadAsync();
        await Expect(alexEditor.Purpose).ToHaveValueAsync("Alex's own purpose.");

        var original = (await agent.CallToolAsync("get_playbook", new Dictionary<string, object?> { ["playbook"] = playbookId })).StructuredContent.ShouldNotBeNull();
        original.GetProperty("playbook").GetProperty("purpose").GetString().ShouldNotBe("Alex's own purpose.");

        var linkId = await CreateAsync(agent, $"Link update {suffix}", $"link-update-{suffix}", "talk");
        await Page.GotoAsync(PlaybookEditorPage.PathOf(linkId));
        await Expect(editor.Form).ToBeVisibleAsync();
        await editor.Share.ClickAsync();
        await share.ChooseAsync("link");
        await share.Done.ClickAsync();
        await Expect(share.Root).ToHaveCountAsync(0);

        await using var miraContext = await Browser.NewContextAsync(ContextOptions());
        var miraPage = await miraContext.NewPageAsync();
        await SignIn.AsAsync(miraPage, TestUser.Mira);
        await miraPage.GotoAsync(PlaybookPublicPage.PathOf(linkId));
        var publicPage = new PlaybookPublicPage(miraPage);
        await Expect(publicPage.Name).ToHaveTextAsync($"Link update {suffix}");
        await publicPage.Add.ClickAsync();
        await Expect(miraPage).ToHaveURLAsync(PlaybookEditorPage.SavedUrl());
        var miraList = new PlaybooksPage(miraPage);
        await miraList.GotoAsync();
        await Expect(miraList.Row("shared", $"Link update {suffix}")).ToHaveCountAsync(1);
        await Expect(miraList.Empty).ToBeVisibleAsync();
    }

    private static async Task<string> PublishedTemplateAsync(McpClient agent, string name)
    {
        var created = await AgentSeed.CallAsync(agent, "create_template", new() { ["name"] = name, ["from"] = "talk" });
        var id = created.GetProperty("template").GetString().ShouldNotBeNull();
        await AgentSeed.CallAsync(agent, "publish_template", new() { ["template"] = id });
        return id;
    }

    private static async Task<string> CreateAsync(McpClient agent, string name, string shortName, string template)
    {
        var created = await AgentSeed.CallAsync(agent, "create_playbook", new()
        {
            ["name"] = name,
            ["shortName"] = shortName,
            ["purpose"] = "A quarterly update for leadership.",
            ["prompt"] = "Read the quarter's numbers, then build the update.",
            ["inputs"] = Array.Empty<object>(),
            ["template"] = template,
        });
        return created.GetProperty("playbook").GetString().ShouldNotBeNull();
    }

    // Ids list_playbooks gives for the person (Alex's own agent, so what he is shown over MCP matches the app).
    private static async Task<IReadOnlyList<string>> ListedAsync(TestUser person)
    {
        await using var theirs = await AgentSeed.ConnectAsync(person);
        var listed = await AgentSeed.CallAsync(theirs, "list_playbooks", []);
        return [.. listed.GetProperty("playbooks").EnumerateArray().Select(p => p.GetProperty("id").GetString()!)];
    }

    private static async Task<IReadOnlyList<string>> TemplateViewersAsync(IPage page, string templateId)
    {
        var response = await page.APIRequest.GetAsync($"/api/templates/{templateId}/sharing");
        response.Status.ShouldBe(200, await response.TextAsync());
        var json = JsonDocument.Parse(await response.TextAsync()).RootElement;
        return [.. json.GetProperty("viewers").EnumerateArray().Select(v => v.GetString()!)];
    }
}
