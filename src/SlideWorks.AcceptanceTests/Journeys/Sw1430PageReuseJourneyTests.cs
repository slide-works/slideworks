using SlideWorks.AcceptanceTests.Pages;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.AcceptanceTests.Journeys;

// SW-1430: Sam writes a page and makes it public, Alex pulls it into his own playbook through the picker and follows
// Sam's edits (D1), then Sam makes it private (Alex's part shows missing) and public again (the part comes back) (D2).
public class Sw1430PageReuseJourneyTests : AcceptanceTest
{
    private const string FIRST_TEXT = "Open with the one decision this review needs from the room.";
    private const string EDITED_TEXT = "Open with the decision, then the two options, then the cost of waiting.";

    [Test]
    public async Task PageReuse_WhenSamPublishesAPageAndAlexAddsIt_ShouldJoinItAndFollowEdits()
    {
        var suffix = Guid.NewGuid().ToString("N")[..8];
        var pageName = $"Opening decision {suffix}";
        await SignIn.AsAsync(Page, TestUser.Sam);
        var sam = new PageEditorPage(Page);
        var pageId = await CreatePublicPageAsync(sam, pageName, suffix);

        await using var alexContext = await NewPersonContextAsync(TestUser.Alex);
        var alexPage = await alexContext.NewPageAsync();
        var alex = new PlaybookEditorPage(alexPage);
        var parts = new PlaybookPartsPanel(alexPage);
        await AlexAddsPageAsync(alexPage, alex, parts, pageName, pageId, suffix);

        await Expect(parts.Joined).ToBeVisibleAsync();
        await Expect(parts.JoinedText).ToContainTextAsync(FIRST_TEXT);

        await sam.TextField.FillAsync(EDITED_TEXT);
        // Wait for the save's response, so Alex's reload below reads the saved text.
        var saved = await Page.RunAndWaitForResponseAsync(
            async () => await sam.Save.ClickAsync(),
            response => response.Request.Method == "PUT" && response.Url.Contains("/api/pages/", StringComparison.Ordinal));
        saved.Ok.ShouldBeTrue();

        await alexPage.ReloadAsync();
        await Expect(parts.JoinedText).ToContainTextAsync(EDITED_TEXT);
        await Expect(parts.JoinedText).Not.ToContainTextAsync(FIRST_TEXT);
        await Expect(parts.Part).ToHaveCountAsync(2);
    }

    [Test]
    public async Task PageReuse_WhenSamMakesThePagePrivate_ShouldShowItMissingForAlexUntilPublicAgain()
    {
        var suffix = Guid.NewGuid().ToString("N")[..8];
        var pageName = $"Closing ask {suffix}";
        await SignIn.AsAsync(Page, TestUser.Sam);
        var sam = new PageEditorPage(Page);
        var pageId = await CreatePublicPageAsync(sam, pageName, suffix);

        await using var alexContext = await NewPersonContextAsync(TestUser.Alex);
        var alexPage = await alexContext.NewPageAsync();
        var alex = new PlaybookEditorPage(alexPage);
        var parts = new PlaybookPartsPanel(alexPage);
        await AlexAddsPageAsync(alexPage, alex, parts, pageName, pageId, suffix);
        await Expect(parts.JoinedText).ToContainTextAsync(FIRST_TEXT);

        var share = new PageShareDialog(Page);
        await ChooseLevelAsync(sam, share, "private");
        await Expect(sam.ConfirmDialog).ToBeVisibleAsync();
        await Expect(sam.ConfirmDialog).ToContainTextAsync("It's in 1 playbook. 1 by other people lose it");
        await sam.ConfirmButton.ClickAsync();
        await Expect(share.Root).ToHaveCountAsync(0);
        await Expect(sam.SharePill).ToHaveTextAsync("Private");

        await alexPage.ReloadAsync();
        await Expect(parts.Missing).ToHaveCountAsync(1);
        await Expect(parts.Missing).ToContainTextAsync("made this page private on");
        await Expect(parts.Missing).ToContainTextAsync("Runs skip this part, and the agent says so at the end.");
        await Expect(parts.JoinedText).Not.ToContainTextAsync(FIRST_TEXT);

        await ChooseLevelAsync(sam, share, "public");
        await Expect(sam.ConfirmDialog).ToBeVisibleAsync();
        await sam.ConfirmButton.ClickAsync();
        await Expect(share.Root).ToHaveCountAsync(0);
        await Expect(sam.SharePill).ToHaveTextAsync("Public");

        await alexPage.ReloadAsync();
        await Expect(parts.Missing).ToHaveCountAsync(0);
        await Expect(parts.Part).ToHaveCountAsync(2);
        await Expect(parts.JoinedText).ToContainTextAsync(FIRST_TEXT);
    }

    // Sam writes a page, saves it, and makes it public through the dialog that names the server. Returns the page's id.
    private async Task<string> CreatePublicPageAsync(PageEditorPage sam, string name, string suffix)
    {
        await sam.GotoNewAsync();
        await Expect(sam.Form).ToBeVisibleAsync();
        await sam.NameField.FillAsync(name);
        await sam.ShortNameField.FillAsync($"page-{suffix}");
        await sam.PurposeField.FillAsync("How a review opens.");
        await sam.TextField.FillAsync(FIRST_TEXT);
        await sam.Save.ClickAsync();
        await Expect(Page).ToHaveURLAsync(PageEditorPage.SavedUrl());
        var id = PageEditorPage.SavedUrl().Match(Page.Url).Groups["id"].Value;

        var share = new PageShareDialog(Page);
        await ChooseLevelAsync(sam, share, "public");
        await Expect(sam.ConfirmDialog).ToBeVisibleAsync();
        await Expect(sam.ConfirmDialog).ToContainTextAsync("Everyone signed in to");
        await sam.ConfirmButton.ClickAsync();
        await Expect(share.Root).ToHaveCountAsync(0);
        await Expect(sam.SharePill).ToHaveTextAsync("Public");
        return id;
    }

    // Picks a level in the page's Share dialog and saves it; a change to or from Public then asks for confirmation.
    private static async Task ChooseLevelAsync(PageEditorPage sam, PageShareDialog share, string level)
    {
        await sam.Share.ClickAsync();
        await share.ChooseAsync(level);
        await share.Save.ClickAsync();
    }

    // Alex starts a playbook, adds Sam's page through the picker and saves; the editor then shows the saved playbook.
    private async Task AlexAddsPageAsync(IPage alexPage, PlaybookEditorPage alex, PlaybookPartsPanel parts, string pageName, string pageId, string suffix)
    {
        await alexPage.GotoAsync(PlaybookEditorPage.NEW_PATH);
        await Expect(alex.Form).ToBeVisibleAsync();
        await alex.Name.FillAsync($"Review kit {suffix}");
        await alex.ShortName.FillAsync($"review-kit-{suffix}");
        await alex.Purpose.FillAsync("A review that opens the way Sam's does.");

        var picker = new PagePickerDialog(alexPage);
        await parts.Add.ClickAsync();
        await Expect(picker.Root).ToBeVisibleAsync();
        await picker.SearchAsync(pageName);
        await picker.SelectAsync(pageId);
        await Expect(picker.PreviewText).ToContainTextAsync(FIRST_TEXT);
        await picker.Add.ClickAsync();
        await Expect(picker.Root).ToHaveCountAsync(0);
        await Expect(parts.Part).ToHaveCountAsync(2);

        await alex.Save.ClickAsync();
        await Expect(alexPage).ToHaveURLAsync(PlaybookEditorPage.SavedUrl());
    }

    private async Task<IBrowserContext> NewPersonContextAsync(TestUser person)
    {
        var context = await Browser.NewContextAsync(new BrowserNewContextOptions
        {
            BaseURL = AcceptanceApp.BaseUrl,
            ViewportSize = new ViewportSize { Width = 1280, Height = 800 },
        });
        var page = await context.NewPageAsync();
        await SignIn.AsAsync(page, person);
        await page.CloseAsync();
        return context;
    }
}
