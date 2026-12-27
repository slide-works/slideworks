using System.Net;
using System.Text.RegularExpressions;
using ModelContextProtocol.Client;
using ModelContextProtocol.Protocol;
using SlideWorks.AcceptanceTests.Journeys.Support;
using SlideWorks.AcceptanceTests.Pages;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.AcceptanceTests.Journeys;

// SW-1614: sharing with a team from the directory, and a public playbook that everyone may edit. Teams arrive as the sync
// tool sends them, over the local listener. The app is shared and a sync deletes the teams it isn't told about, so this
// fixture runs on its own, and each team has an id and a name of its own.
[NonParallelizable]
public partial class Sw1614TeamSharingJourneyTests : AcceptanceTest
{
    private const string CANT_OPEN = "This part is a page you can't open. Build without it";

    private readonly ScimClient _directory = new(new Uri(AcceptanceApp.DirectoryUrl).Port);
    private readonly List<string> _teams = [];

    [TearDown]
    public async Task DeleteTeams()
    {
        foreach (var id in _teams)
        {
            using var response = await _directory.DeleteAsync($"Groups/{id}");
            response.StatusCode.ShouldBeOneOf(HttpStatusCode.NoContent, HttpStatusCode.NotFound);
        }
        _teams.Clear();
    }

    [OneTimeTearDown]
    public void CloseDirectory() => _directory.Dispose();

    [Test]
    public async Task TeamShare_WhenAMemberLeavesTheTeam_ShouldTakeAwayTheDeckTheyCouldEdit()
    {
        var suffix = Guid.NewGuid().ToString("N")[..8];
        var team = $"Payments platform {suffix}";
        var externalId = $"journey-{suffix}";
        var teamId = await AddTeamAsync(externalId, team, TestUser.Mira.Email, TestUser.Alex.Email);
        var title = $"Q3 roadmap {suffix}";
        var decks = new DecksPage(Page);
        var deck = new DeckPage(Page);
        var dialog = new SharingDialog(Page);
        await SignIn.AsAsync(Page, TestUser.Sam);
        await decks.GotoAsync();
        await decks.CreateDeckAsync(title);
        await Expect(Page).ToHaveURLAsync(DeckPageUrl());
        await Expect(deck.Title).ToHaveTextAsync(title);
        var deckId = DeckPageUrl().Match(Page.Url).Groups["id"].Value;

        await deck.Share.ClickAsync();
        await dialog.ChooseAsync("named");
        await dialog.EmailInput.FillAsync("pay");
        await dialog.Suggestions.Filter(new LocatorFilterOptions { HasText = team }).ClickAsync();
        await dialog.TeamAccess(team).SelectOptionAsync("write");
        await dialog.Save.ClickAsync();
        await Expect(dialog.Root).ToHaveCountAsync(0);
        await Expect(deck.SharingLevel).ToHaveTextAsync("Shared with 1 team");

        await Sessions.SwitchSessionAsync(Page, TestUser.Mira);
        await decks.GotoAsync();
        var row = decks.SharedRow(title);
        await Expect(row).ToHaveCountAsync(1);
        await Expect(DecksPage.SharedAccess(row)).ToHaveTextAsync("Can edit");
        await DecksPage.SharedTitle(row).ClickAsync();
        await Expect(Page).ToHaveURLAsync(DeckPageUrl());
        await Expect(deck.AccessBadge).ToHaveTextAsync("Can edit");
        await deck.Look.ChoosePaletteAsync("midnight");
        await Expect(deck.ActivityRows.First).ToContainTextAsync("palette");

        using (var response = await _directory.PutAsync($"Groups/{teamId}", Group(externalId, team, TestUser.Alex.Email)))
        {
            response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        }

        await deck.GotoAsync(deckId);
        await Expect(deck.NotFound).ToHaveTextAsync("Deck not found");
        await Expect(deck.LookPanel).ToHaveCountAsync(0);
        var player = new PlayerPage(Page);
        await player.GotoAsync(deckId);
        await Expect(player.NotFound).ToHaveTextAsync("Deck not found");
        await decks.GotoAsync();
        await Expect(decks.Library).ToBeVisibleAsync();
        await Expect(decks.SharedRow(title)).ToHaveCountAsync(0);
    }

    [Test]
    public async Task TeamShare_WhenThePlaybookUsesAPrivatePage_ShouldLeaveThatPartOutUntilThePageIsSharedToo()
    {
        var suffix = Guid.NewGuid().ToString("N")[..8];
        var team = $"Payments platform {suffix}";
        await AddTeamAsync($"journey-{suffix}", team, TestUser.Mira.Email);
        var pageName = $"Salary bands {suffix}";
        var pageShort = $"salary-bands-{suffix}";
        var pageText = $"Quote the band for each role {suffix}.";
        var playbookName = $"Planning review {suffix}";
        const string OwnText = "Then build one slide per finished story.";
        string pageId;
        string playbookId;
        await using (var sam = await AgentSeed.ConnectAsync(TestUser.Sam))
        {
            var page = await AgentSeed.CallAsync(sam, "create_page", new()
            {
                ["name"] = pageName,
                ["shortName"] = pageShort,
                ["purpose"] = "What the team is paid.",
                ["text"] = pageText,
            });
            pageId = page.GetProperty("page").GetProperty("id").GetString()!;
            var playbook = await AgentSeed.CallAsync(sam, "create_playbook", new()
            {
                ["name"] = playbookName,
                ["shortName"] = $"planning-review-{suffix}",
                ["purpose"] = "A planning review deck.",
                ["prompt"] = OwnText,
                ["inputs"] = Array.Empty<object>(),
                ["parts"] = new[] { pageId, "prompt" },
            });
            playbookId = playbook.GetProperty("playbook").GetString()!;
        }

        await SignIn.AsAsync(Page, TestUser.Sam);
        await Page.GotoAsync(PlaybookEditorPage.PathOf(playbookId));
        var editor = new PlaybookEditorPage(Page);
        var sharing = new PlaybookShareDialog(Page);
        await editor.Share.ClickAsync();
        await sharing.Level("named").CheckAsync();
        await sharing.List.AddTeamAsync(team);
        await Expect(sharing.PrivateNote).ToContainTextAsync(pageName);
        await sharing.Save.ClickAsync();
        await Expect(sharing.Root).ToHaveCountAsync(0);
        await Expect(editor.SharingPill).ToHaveTextAsync("1 team");

        await using var miraContext = await Browser.NewContextAsync(ContextOptions());
        var miraPage = await miraContext.NewPageAsync();
        await SignIn.AsAsync(miraPage, TestUser.Mira);
        var miraLibrary = new PlaybooksPage(miraPage);
        await miraLibrary.GotoAsync();
        var shared = miraLibrary.Row("shared", playbookName);
        await Expect(PlaybooksPage.MissingOf(shared)).ToContainTextAsync("1 missing");
        await Expect(miraLibrary.Root).Not.ToContainTextAsync(pageName);
        await PlaybooksPage.OpenOf(shared).ClickAsync();
        var miraEditor = new PlaybookEditorPage(miraPage);
        var miraParts = new PlaybookPartsPanel(miraPage);
        await Expect(miraParts.Missing).ToHaveTextAsync($"A page you can't open. Runs skip it. Ask {TestUser.Sam.Name} to share it.");
        await Expect(miraParts.JoinedText).ToContainTextAsync(OwnText);
        await Expect(miraParts.JoinedText).ToContainTextAsync(CANT_OPEN);
        await Expect(miraEditor.Root).Not.ToContainTextAsync(pageName);
        await Expect(miraEditor.Root).Not.ToContainTextAsync(pageShort);
        await Expect(miraEditor.Root).Not.ToContainTextAsync(pageText);

        await using var mira = await AgentSeed.ConnectAsync(TestUser.Mira);
        var without = await RunAsync(mira, playbookId);
        without.ShouldContain(OwnText);
        without.ShouldContain(CANT_OPEN);
        without.ShouldNotContain(pageName);
        without.ShouldNotContain(pageShort);
        without.ShouldNotContain(pageText);

        await Page.GotoAsync(PageEditorPage.PathOf(pageId));
        var pageEditor = new PageEditorPage(Page);
        var pageSharing = new PageShareDialog(Page);
        await pageEditor.Share.ClickAsync();
        await pageSharing.ChooseAsync("named");
        await pageSharing.List.AddTeamAsync(team);
        await pageSharing.Save.ClickAsync();
        await Expect(pageSharing.Root).ToHaveCountAsync(0);
        await Expect(pageEditor.SharePill).ToHaveTextAsync("1 team");

        await miraPage.ReloadAsync();
        await Expect(miraParts.Part).ToHaveCountAsync(2);
        await Expect(miraParts.JoinedText).ToContainTextAsync(pageText);
        await Expect(miraParts.Missing).ToHaveCountAsync(0);
        var with = await RunAsync(mira, playbookId);
        with.ShouldContain(pageText);
        with.ShouldContain(OwnText);
        with.ShouldNotContain(CANT_OPEN);
    }

    [Test]
    public async Task PublicPlaybook_WhenEveryoneMayEdit_ShouldTakeAnothersSaveAndKeepShareAndDeleteFromThem()
    {
        var suffix = Guid.NewGuid().ToString("N")[..8];
        var changed = $"Open with what shipped {suffix}.";
        var playbookName = $"Release note {suffix}";
        string playbookId;
        await using (var sam = await AgentSeed.ConnectAsync(TestUser.Sam))
        {
            var playbook = await AgentSeed.CallAsync(sam, "create_playbook", new()
            {
                ["name"] = playbookName,
                ["shortName"] = $"release-note-{suffix}",
                ["purpose"] = "What shipped.",
                ["prompt"] = "Write one slide on what shipped this week.",
                ["inputs"] = Array.Empty<object>(),
            });
            playbookId = playbook.GetProperty("playbook").GetString()!;
        }

        await SignIn.AsAsync(Page, TestUser.Sam);
        await Page.GotoAsync(PlaybookEditorPage.PathOf(playbookId));
        var editor = new PlaybookEditorPage(Page);
        var sharing = new PlaybookShareDialog(Page);
        await editor.Share.ClickAsync();
        await sharing.Level("public").CheckAsync();
        await sharing.Everyone.SelectOptionAsync("write");
        await Expect(sharing.EveryoneWarning).ToBeVisibleAsync();
        await sharing.Save.ClickAsync();
        await Expect(sharing.Root).ToHaveCountAsync(0);
        await Expect(editor.SharingPill).ToHaveTextAsync("Public · everyone can edit");

        await using var alexContext = await Browser.NewContextAsync(ContextOptions());
        var alexPage = await alexContext.NewPageAsync();
        await SignIn.AsAsync(alexPage, TestUser.Alex);
        var alexLibrary = new PlaybooksPage(alexPage);
        await alexLibrary.GotoAsync();
        var theirs = alexLibrary.Row("public", playbookName);
        await Expect(PlaybooksPage.AccessOf(theirs)).ToHaveTextAsync("Can edit");
        await PlaybooksPage.OpenOf(theirs).ClickAsync();
        var alex = new PlaybookEditorPage(alexPage);
        await Expect(alex.AccessPill).ToHaveTextAsync("Can edit");
        await Expect(alex.Share).ToHaveCountAsync(0);
        await alex.More.ClickAsync();
        await Expect(alex.DuplicateItem).ToBeVisibleAsync();
        await Expect(alex.DeleteItem).ToHaveCountAsync(0);
        await alex.More.ClickAsync();

        await alex.Prompt.FillAsync(changed);
        var saved = await alexPage.RunAndWaitForResponseAsync(
            async () => await alex.Save.ClickAsync(),
            response => response.Request.Method == "PUT" && response.Url.Contains("/api/playbooks/", StringComparison.Ordinal));
        saved.Status.ShouldBe((int)HttpStatusCode.OK);

        await Page.ReloadAsync();
        await Expect(editor.Prompt).ToHaveValueAsync(changed);
    }

    private static object Group(string externalId, string name, params string[] emails)
        => new { externalId, displayName = name, members = emails.Select(email => new { value = email }).ToArray() };

    // Adds a team as the sync tool does and returns SlideWorks' id for it; TearDown deletes it.
    private async Task<string> AddTeamAsync(string externalId, string name, params string[] emails)
    {
        using var response = await _directory.PostAsync("Groups", Group(externalId, name, emails));
        response.StatusCode.ShouldBe(HttpStatusCode.Created, await response.Content.ReadAsStringAsync());
        var id = (await ScimClient.ReadAsync(response)).GetProperty("id").GetString()!;
        _teams.Add(id);
        return id;
    }

    // Everything get_playbook hands an agent: the brief and the structured content.
    private static async Task<string> RunAsync(McpClient agent, string playbookId)
    {
        var result = await agent.CallToolAsync("get_playbook", new Dictionary<string, object?> { ["playbook"] = playbookId });
        var text = string.Concat(result.Content.OfType<TextContentBlock>().Select(block => block.Text));
        (result.IsError ?? false).ShouldBeFalse(text);
        var structured = result.StructuredContent.ShouldNotBeNull().GetRawText();
        return $"{text}\n{structured}";
    }

    [GeneratedRegex(@"/decks/(?<id>[0-9A-Za-z]{12})$")]
    private static partial Regex DeckPageUrl();
}
