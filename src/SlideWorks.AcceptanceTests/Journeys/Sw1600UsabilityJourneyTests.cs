using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using ModelContextProtocol.Client;
using ModelContextProtocol.Protocol;
using SlideWorks.AcceptanceTests.Pages;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.AcceptanceTests.Journeys;

// SW-1600, one journey for each thing that changed: a page's file reaches another person's agent, the slide dialog and
// the way back from the player, a new playbook that becomes a page with a preview message, and a preview that makes no deck.
public class Sw1600UsabilityJourneyTests : AcceptanceTest
{
    private const string SCRIPT = "import csv\n\n# Totals the sprint points.\nprint(sum(int(r['points']) for r in csv.DictReader(open('sprint.csv'))))\n";

    [Test]
    public async Task PageFile_WhenSamPublishesAPageWithAScript_ShouldReachAlexsPlaybookRunByteForByte()
    {
        var suffix = Guid.NewGuid().ToString("N")[..8];
        var shortName = $"sprint-points-{suffix}";
        var bytes = Encoding.UTF8.GetBytes(SCRIPT);
        await SignIn.AsAsync(Page, TestUser.Sam);
        var sam = new PageEditorPage(Page);
        await sam.GotoNewAsync();
        await Expect(sam.Form).ToBeVisibleAsync();
        await sam.NameField.FillAsync($"Sprint points {suffix}");
        await sam.ShortNameField.FillAsync(shortName);
        await sam.PurposeField.FillAsync("Totals the sprint.");
        await sam.TextField.FillAsync("Run `totals.py` and show the number.");
        await sam.FileInput.SetInputFilesAsync(new FilePayload { Name = "totals.py", MimeType = "text/x-python", Buffer = bytes });
        await Expect(sam.FileRows).ToHaveCountAsync(1);
        await Expect(sam.UploadWaiting).ToHaveCountAsync(0);
        await sam.Save.ClickAsync();
        await Expect(Page).ToHaveURLAsync(PageEditorPage.SavedUrl());
        var pageId = PageEditorPage.SavedUrl().Match(Page.Url).Groups["id"].Value;
        var share = new PageShareDialog(Page);
        await sam.Share.ClickAsync();
        await share.ChooseAsync("public");
        await share.Save.ClickAsync();
        await sam.ConfirmButton.ClickAsync();
        await Expect(share.Root).ToHaveCountAsync(0);
        await Expect(sam.SharePill).ToHaveTextAsync("Public");

        await using var alex = await AgentSeed.ConnectAsync(TestUser.Alex);
        var playbook = $"points-run-{suffix}";
        await AgentSeed.CallAsync(alex, "create_playbook", new()
        {
            ["name"] = $"Points run {suffix}",
            ["shortName"] = playbook,
            ["purpose"] = "Uses Sam's page.",
            ["prompt"] = "Then build one slide with the total.",
            ["inputs"] = Array.Empty<object>(),
            ["parts"] = new[] { pageId, "prompt" },
        });
        var run = await alex.CallToolAsync("get_playbook", new Dictionary<string, object?> { ["playbook"] = playbook });
        var brief = TextOf(run);
        (run.IsError ?? false).ShouldBeFalse(brief);
        var row = Regex.Match(brief, $@"^\| {shortName}/totals\.py \| (?<id>pf_\w+) \|", RegexOptions.Multiline);
        row.Success.ShouldBeTrue(brief);

        var file = await alex.CallToolAsync("get_page_file", new Dictionary<string, object?> { ["file"] = row.Groups["id"].Value });
        TextOf(file).ShouldBe(SCRIPT);
        var curl = file.StructuredContent.ShouldNotBeNull().GetProperty("curl").GetString()!;
        var url = Regex.Match(curl, "\"(?<url>http[^\"]+)\"").Groups["url"].Value;
        using var http = new HttpClient();
        (await http.GetByteArrayAsync(url)).ShouldBe(bytes);
    }

    [Test]
    public async Task SlideDialog_WhenPresentedAndLeftOnSlide4_ShouldReopenSlide4AndSendAViewerToDecks()
    {
        await using var agent = await AgentSeed.ConnectAsync(TestUser.Sam);
        var deckId = (await AgentSeed.CallAsync(agent, "create_deck", new() { ["title"] = $"Q3 roadmap {Guid.NewGuid():N}" }))
            .GetProperty("deck").GetString()!;
        await AgentSeed.AddQuotesAsync(TestUser.Sam, deckId, "Ship small.", "Ship often.", "Measure it.", "Tell people.");

        await SignIn.AsAsync(Page, TestUser.Sam);
        var deck = new DeckPage(Page);
        await deck.GotoAsync(deckId);
        await deck.SelectSlideAsync(3);
        await Expect(deck.SlideDialogTitle).ToHaveTextAsync("Slide 3 of 4");
        await Expect(deck.SlidePresent).ToContainTextAsync("Present from slide 3");
        await deck.SlidePresent.ClickAsync();

        var player = new PlayerPage(Page);
        await Expect(player.Count).ToHaveTextAsync("3 / 4");
        await Page.Keyboard.PressAsync("ArrowRight");
        await Expect(player.Count).ToHaveTextAsync("4 / 4");
        await Expect(player.BackLink).ToHaveAccessibleNameAsync("Back to deck");
        await player.BackLink.ClickAsync();

        await Expect(Page).ToHaveURLAsync($"{AcceptanceApp.BaseUrl}{DeckPage.PathFor(deckId)}#4");
        await Expect(deck.SlideDialogTitle).ToHaveTextAsync("Slide 4 of 4");

        var shared = await Page.APIRequest.PutAsync($"/api/decks/{deckId}/sharing", new APIRequestContextOptions
        {
            DataObject = new { level = "named", viewers = new[] { TestUser.Alex.Email } },
            Headers = new Dictionary<string, string> { ["Origin"] = AcceptanceApp.BaseUrl },
        });
        shared.Status.ShouldBe(200, await shared.TextAsync());
        await LeavePageAsync();
        await Page.Context.ClearCookiesAsync();
        await SignIn.AsAsync(Page, TestUser.Alex);

        await player.GotoAsync(deckId);
        await Expect(player.BackLink).ToHaveAccessibleNameAsync("Back to decks");
        await player.BackLink.ClickAsync();
        await Expect(new DecksPage(Page).Library).ToBeVisibleAsync();
        await Expect(Page).ToHaveURLAsync(AcceptanceApp.BaseUrl + DecksPage.PATH);
    }

    [Test]
    public async Task NewPlaybook_WhenTurnedIntoAPage_ShouldKeepTheWordsAndNameThePageAndTemplateToPreview()
    {
        var suffix = Guid.NewGuid().ToString("N")[..8];
        var name = $"Release note {suffix}";
        const string Words = "Write one slide on what shipped this week.";
        await SignIn.AsAsync(Page, TestUser.Sam);
        await Page.GotoAsync(PlaybookEditorPage.NEW_PATH);
        var playbook = new PlaybookEditorPage(Page);
        await playbook.Name.FillAsync(name);
        await playbook.ShortName.FillAsync($"release-note-{suffix}");
        await playbook.Prompt.FillAsync(Words);

        await playbook.Save.ClickAsync();
        await Expect(playbook.SaveProblems).ToHaveTextAsync("Not saved yet. Fill in: What it is for.");

        await playbook.Purpose.FillAsync("What shipped.");
        await playbook.MakePage.ClickAsync();
        await playbook.LeaveWithoutSaving.ClickAsync();
        var page = new PageEditorPage(Page);
        await Expect(page.BroughtOver).ToBeVisibleAsync();
        await Expect(page.NameField).ToHaveValueAsync(name);
        await Expect(page.ShortNameField).ToHaveValueAsync($"release-note-{suffix}");
        await Expect(page.PurposeField).ToHaveValueAsync("What shipped.");
        await Expect(page.TextField).ToHaveValueAsync(Words);

        await page.Save.ClickAsync();
        await Expect(Page).ToHaveURLAsync(PageEditorPage.SavedUrl());
        var pageId = PageEditorPage.SavedUrl().Match(Page.Url).Groups["id"].Value;
        await page.Preview.ClickAsync();
        await page.PreviewTemplate.SelectOptionAsync("workshop");

        await Expect(page.PreviewMessage).ToHaveTextAsync(
            $"Use SlideWorks to preview the page \"release-note-{suffix}\" ({pageId}) on the template \"workshop\": call try_page and follow its steps.");
    }

    [Test]
    public async Task TryPage_WhenItsSlidesAreDrawn_ShouldDrawEverySlideAndMakeNoDeck()
    {
        var suffix = Guid.NewGuid().ToString("N")[..8];
        var draftTitle = $"Preview only {suffix}";
        await using var agent = await AgentSeed.ConnectAsync(TestUser.Sam);
        await AgentSeed.CallAsync(agent, "create_deck", new() { ["title"] = $"Already there {suffix}" });
        await SignIn.AsAsync(Page, TestUser.Sam);
        var decks = new DecksPage(Page);
        await decks.GotoAsync();
        await Expect(decks.Row($"Already there {suffix}")).ToBeVisibleAsync();
        var before = await decks.Rows.CountAsync();

        var tried = await agent.CallToolAsync("try_page", new Dictionary<string, object?> { ["text"] = "Quote the two rules we work by." });
        (tried.IsError ?? false).ShouldBeFalse(TextOf(tried));
        var renderUrl = tried.StructuredContent.ShouldNotBeNull().GetProperty("renderUrl").GetString()!;

        await using var headless = await Browser.NewContextAsync(new() { ViewportSize = new() { Width = 1920, Height = 1080 } });
        var tab = await headless.NewPageAsync();
        await tab.GotoAsync(renderUrl);
        var draft = new DraftRenderPage(tab);
        await draft.ChooseSlidesAsync(JsonSerializer.Serialize(new
        {
            title = draftTitle,
            slides = new[]
            {
                new { layout = "quote", slots = new { quote = "Ship small.", attribution = "Sam Rivera" } },
                new { layout = "quote", slots = new { quote = "Measure it.", attribution = "Mira Okafor" } },
            },
        }));
        await Expect(draft.Root).ToHaveAttributeAsync("data-settled", "true");
        await Expect(draft.Slides).ToHaveCountAsync(2);
        foreach (var slide in await draft.Slides.AllAsync())
        {
            await Expect(slide).ToHaveAttributeAsync("data-ready", "true");
        }

        await decks.GotoAsync();
        await Expect(decks.Row($"Already there {suffix}")).ToBeVisibleAsync();
        await Expect(decks.Rows).ToHaveCountAsync(before);
        await Expect(decks.Row(draftTitle)).ToHaveCountAsync(0);
    }

    private static string TextOf(CallToolResult result) => string.Concat(result.Content.OfType<TextContentBlock>().Select(block => block.Text));
}
