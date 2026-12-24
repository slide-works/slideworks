using ModelContextProtocol.Client;
using ModelContextProtocol.Protocol;
using SlideWorks.AcceptanceTests.Pages;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.AcceptanceTests.Journeys;

// SW-1430: Sam's playbook uses one of his private pages. He makes the playbook public, accepts "Make both public", and
// Alex finds it under Public and opens it read only. Then Alex's agent tries Sam's public page and runs a playbook that
// joins it. Pages and playbooks are written through the agent's tools, as the app and the agents do.
public class Sw1430PlaybookVisibilityJourneyTests : AcceptanceTest
{
    [Test]
    public async Task PlaybookVisibility_WhenSamMakesAPlaybookPublic_ShouldOfferMakeBothPublicAndAlexCanOpenIt()
    {
        var suffix = Guid.NewGuid().ToString("N")[..8];
        var pageName = $"House rules {suffix}";
        var playbookName = $"Sprint review {suffix}";
        await using (var sam = await AgentSeed.ConnectAsync(TestUser.Sam))
        {
            var page = await AgentSeed.CallAsync(sam, "create_page", new()
            {
                ["name"] = pageName,
                ["shortName"] = $"house-rules-{suffix}",
                ["purpose"] = "Rules every deck follows.",
                ["text"] = "One idea a slide.",
            });
            await AgentSeed.CallAsync(sam, "create_playbook", new()
            {
                ["name"] = playbookName,
                ["shortName"] = $"sprint-review-{suffix}",
                ["purpose"] = "A sprint review deck.",
                ["prompt"] = "Build one slide per finished story.",
                ["inputs"] = Array.Empty<object>(),
                ["parts"] = new[] { page.GetProperty("page").GetProperty("shortName").GetString()!, "prompt" },
            });
        }

        await SignIn.AsAsync(Page, TestUser.Sam);
        var library = new PlaybooksPage(Page);
        await library.GotoAsync();
        var row = library.Row("mine", playbookName);
        await Expect(row).ToBeVisibleAsync();
        await Expect(PlaybooksPage.VisibilityOf(row)).ToContainTextAsync("Private");
        await PlaybooksPage.OpenOf(row).ClickAsync();
        var editor = new PlaybookEditorPage(Page);
        var sharing = new PlaybookShareDialog(Page);
        await editor.Share.ClickAsync();
        await sharing.Level("public").CheckAsync();
        await sharing.Save.ClickAsync();
        await Expect(editor.VisibilityDialog).ToBeVisibleAsync();
        await Expect(editor.VisibilityDialog).ToContainTextAsync(pageName);
        await editor.VisibilityConfirm.ClickAsync();
        await Expect(editor.VisibilityDialog).ToHaveCountAsync(0);
        await Expect(editor.SharingPill).ToHaveTextAsync("Public");

        await using var alexContext = await Browser.NewContextAsync(ContextOptions());
        var alexPage = await alexContext.NewPageAsync();
        await SignIn.AsAsync(alexPage, TestUser.Alex);
        var alexLibrary = new PlaybooksPage(alexPage);
        await alexLibrary.GotoAsync();
        var theirs = alexLibrary.Row("public", playbookName);
        await Expect(theirs).ToBeVisibleAsync();
        await PlaybooksPage.OpenOf(theirs).ClickAsync();
        var alexEditor = new PlaybookEditorPage(alexPage);
        await Expect(alexEditor.ReadOnlyBanner).ToBeVisibleAsync();
        await Expect(alexEditor.Header).ToBeVisibleAsync();
        await Expect(alexEditor.Share).ToHaveCountAsync(0);
        await Expect(alexEditor.Prompt).ToBeEditableAsync(new() { Editable = false });

        // The page became public with the playbook: Alex's agent reads the playbook and gets the page's text, not a missing part.
        var playbookId = PlaybookEditorPage.SavedUrl().Match(alexPage.Url).Groups["id"].Value;
        await using var alex = await AgentSeed.ConnectAsync(TestUser.Alex);
        var read = await alex.CallToolAsync("get_playbook", new Dictionary<string, object?> { ["playbook"] = playbookId });
        var brief = TextOf(read);
        (read.IsError ?? false).ShouldBeFalse(brief);
        brief.ShouldContain("One idea a slide.");
        brief.ShouldNotContain("This part is missing");
        var parts = read.StructuredContent.ShouldNotBeNull().GetProperty("playbook").GetProperty("parts").EnumerateArray().ToList();
        parts.Count(p => p.GetProperty("kind").GetString() == "page").ShouldBe(1);
        parts.Single(p => p.GetProperty("kind").GetString() == "page").GetProperty("visibility").GetString().ShouldBe("public");
        parts.Single(p => p.GetProperty("kind").GetString() == "page").GetProperty("missing").ValueKind.ShouldBe(System.Text.Json.JsonValueKind.Null);
    }

    [Test]
    public async Task Agent_WhenItTriesAPageAndRunsAPlaybook_ShouldGetTheBriefAndTheJoinedPrompt()
    {
        var suffix = Guid.NewGuid().ToString("N")[..8];
        var pageName = $"Sprint data {suffix}";
        var pageShort = $"sprint-data-{suffix}";
        var pageText = $"Read the sprint from the board {suffix}.";
        await using var sam = await AgentSeed.ConnectAsync(TestUser.Sam);
        var created = await AgentSeed.CallAsync(sam, "create_page", new()
        {
            ["name"] = pageName,
            ["shortName"] = pageShort,
            ["purpose"] = "Where the sprint data comes from.",
            ["text"] = pageText,
            ["visibility"] = "public",
        });
        var pageId = created.GetProperty("page").GetProperty("id").GetString()!;

        await using var alex = await AgentSeed.ConnectAsync(TestUser.Alex);
        var tried = await alex.CallToolAsync("try_page", new Dictionary<string, object?> { ["page"] = pageShort });
        var brief = TextOf(tried);
        (tried.IsError ?? false).ShouldBeFalse(brief);
        brief.ShouldStartWith($"# Previewing a page: {pageName}  ({pageShort} · {pageId} · revision 1)\nBy {TestUser.Sam.Name}, public.");
        brief.ShouldContain("Don't call create_deck");
        brief.ShouldContain($"## Page\n\n{pageText}");
        tried.StructuredContent.ShouldNotBeNull().GetProperty("page").GetProperty("id").GetString().ShouldBe(pageId);

        var playbookShort = $"use-data-{suffix}";
        await AgentSeed.CallAsync(alex, "create_playbook", new()
        {
            ["name"] = $"Uses data {suffix}",
            ["shortName"] = playbookShort,
            ["purpose"] = "Uses Sam's page.",
            ["prompt"] = "Then build one slide per story.",
            ["inputs"] = Array.Empty<object>(),
            ["parts"] = new[] { pageId, "prompt" },
        });
        var read = await alex.CallToolAsync("get_playbook", new Dictionary<string, object?> { ["playbook"] = playbookShort });
        var joined = TextOf(read);
        (read.IsError ?? false).ShouldBeFalse(joined);
        joined.ShouldContain("This prompt is joined from 2 parts.");
        joined.ShouldContain($"<!-- part 1 · page {pageShort} · by {TestUser.Sam.Name} · revision 1 -->\n{pageText}");
        joined.ShouldContain("<!-- part 2 · this playbook's own text -->\nThen build one slide per story.");
    }

    private static string TextOf(CallToolResult result) => string.Concat(result.Content.OfType<TextContentBlock>().Select(block => block.Text));
}
