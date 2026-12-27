using System.Text.Json;
using System.Text.RegularExpressions;
using SlideWorks.AcceptanceTests.Pages;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.AcceptanceTests.Journeys;

// Folders and parent decks end to end: the decks page, the deck page, the player and Trash on the real server. Each test
// signs in people of its own, so every library starts empty. Decks, sharing and (where the move isn't what is being
// tested) families are made through the public routes with the page's own session.
public class Sw1922DeckGroupsJourneyTests : AcceptanceTest
{
    // The first assertion after a hub push waits as long as the repo's other journeys do (15 s).
    private const float PUSH_TIMEOUT = 15_000;

    [Test]
    public async Task Family_WhenAPrivateDeckIsPutInASharedParent_ShouldOpenForThemUntilUndone()
    {
        var sam = TestUser.NewApproved();
        var alex = TestUser.NewApproved();
        var mira = TestUser.NewApproved();
        await SignIn.AsAsync(Page, sam);
        var parentId = await CreateDeckAsync(Page, "Release series");
        var deckId = await CreateDeckAsync(Page, "Launch numbers");
        await ShareAsync(Page, parentId, alex, "read");
        await ShareAsync(Page, deckId, mira, "read");

        // Alex can't open the private deck yet.
        await using var alexContext = await Browser.NewContextAsync(ContextOptions());
        var alexPage = await alexContext.NewPageAsync();
        await SignIn.AsAsync(alexPage, alex);
        var alexPlayer = new PlayerPage(alexPage);
        await alexPlayer.GotoAsync(deckId);
        await Expect(alexPlayer.NotFound).ToHaveTextAsync("Deck not found");

        var decks = new DecksPage(Page);
        await decks.GotoAsync();
        await decks.PutInsideAsync(decks.Row("Launch numbers"), parentId);
        await Expect(decks.SharedNotice).ToContainTextAsync("“Launch numbers” is now shared with 1 person");
        await Expect(decks.SharedNotice).ToContainTextAsync("It’s inside “Release series”.");
        await Expect(DecksPage.FamilyCount(decks.Row("Release series"))).ToContainTextAsync("1 inside");

        // Mira is named on the deck inside only: they see that deck, at top level, and nothing of its parent.
        await using var miraContext = await Browser.NewContextAsync(ContextOptions());
        var miraPage = await miraContext.NewPageAsync();
        await SignIn.AsAsync(miraPage, mira);
        var miraDecks = new DecksPage(miraPage);
        // What the server sends them, not only what the page draws: the page hides a parent it has no row for.
        var response = await miraPage.APIRequest.GetAsync("/api/decks");
        response.Status.ShouldBe(200, await response.TextAsync());
        var library = await response.TextAsync();
        library.ShouldContain(deckId);
        library.ShouldNotContain(parentId);
        library.ShouldNotContain("Release series");
        await miraDecks.GotoAsync();
        await Expect(miraDecks.SharedRow("Launch numbers")).ToBeVisibleAsync();
        await Expect(miraDecks.AnyRows).ToHaveCountAsync(1);
        await Expect(miraDecks.Library).Not.ToContainTextAsync("Release series");
        await Expect(DecksPage.FamilyToggle(miraDecks.SharedRow("Launch numbers"))).ToHaveCountAsync(0);
        await Expect(DecksPage.HiddenParent(miraDecks.SharedRow("Launch numbers"))).ToHaveCountAsync(0);
        var miraParent = new DeckPage(miraPage);
        await miraPage.GotoAsync(DeckPage.PathFor(parentId));
        await Expect(miraParent.Root).ToContainTextAsync("Deck not found");

        // The player reads the deck, joins its live channel and reads it again. Waiting for that second read means only
        // the hub's push can close the page afterwards.
        var reads = 0;
        await alexPage.RunAndWaitForResponseAsync(
            () => alexPlayer.GotoAsync(deckId),
            read => new Uri(read.Url).AbsolutePath == $"/api/play/{deckId}" && ++reads == 2,
            new() { Timeout = PUSH_TIMEOUT });
        await Expect(alexPlayer.Player).ToHaveAttributeAsync("aria-label", "Launch numbers");

        // Alex's page stays open while Sam takes the move back.
        await decks.Undo.ClickAsync();
        await Expect(decks.SharedNotice).ToHaveCountAsync(0);
        await Expect(alexPlayer.NotFound).ToHaveTextAsync("Deck not found", new() { Timeout = PUSH_TIMEOUT });
        await Expect(alexPlayer.Player).ToHaveCountAsync(0);
        await Expect(decks.Row("Launch numbers")).ToBeVisibleAsync();
        await Expect(DecksPage.FamilyCount(decks.Row("Release series"))).ToHaveCountAsync(0);
    }

    [Test]
    public async Task Family_WhenTheParentIsDeletedAndRestored_ShouldReturnWithItsDecks()
    {
        await SignIn.AsAsync(Page, TestUser.NewApproved());
        var parentId = await CreateDeckAsync(Page, "Onboarding series");
        var firstId = await CreateDeckAsync(Page, "Day one");
        var secondId = await CreateDeckAsync(Page, "Day two");
        await MoveAsync(Page, firstId, parentId);
        await MoveAsync(Page, secondId, parentId);
        var decks = new DecksPage(Page);
        var trash = new TrashDecksPage(Page);
        await decks.GotoAsync();
        await Expect(DecksPage.FamilyCount(decks.Row("Onboarding series"))).ToContainTextAsync("2 inside");

        await decks.AskToDeleteAsync(decks.Row("Onboarding series"));
        await Expect(decks.DeleteDialogTitles).ToContainTextAsync("Day one");
        await Expect(decks.DeleteDialogTitles).ToContainTextAsync("Day two");
        await decks.DeleteConfirm.ClickAsync();
        await Expect(decks.Empty).ToBeVisibleAsync();
        await Expect(decks.AnyRows).ToHaveCountAsync(0);

        await decks.Trash.ClickAsync();
        await Expect(trash.Rows).ToHaveCountAsync(1);
        await Expect(TrashDecksPage.Inside(trash.Row("Onboarding series"))).ToHaveTextAsync("with 2 decks inside");
        await TrashDecksPage.Restore(trash.Row("Onboarding series")).ClickAsync();
        await trash.Confirm.ClickAsync();
        await Expect(Page).ToHaveURLAsync(new Regex($"{Regex.Escape(DeckPage.PathFor(parentId))}$"));

        await decks.GotoAsync();
        var parent = decks.Row("Onboarding series");
        await Expect(DecksPage.FamilyCount(parent)).ToContainTextAsync("2 inside");
        await DecksPage.FamilyToggle(parent).ClickAsync();
        await Expect(decks.Row("Day one")).ToBeVisibleAsync();
        await Expect(decks.Row("Day two")).ToBeVisibleAsync();
        await Expect(decks.Rows).ToHaveCountAsync(3);
    }

    [Test]
    public async Task Family_WhenAnEditorAddsTheirDeck_ShouldOutliveTheParent()
    {
        var alex = TestUser.NewApproved();
        var mira = TestUser.NewApproved();
        await SignIn.AsAsync(Page, alex);
        var parentId = await CreateDeckAsync(Page, "Team talks");
        await ShareAsync(Page, parentId, mira, "write");

        await using var miraContext = await Browser.NewContextAsync(ContextOptions());
        var miraPage = await miraContext.NewPageAsync();
        await SignIn.AsAsync(miraPage, mira);
        var deckId = await CreateDeckAsync(miraPage, "Mira’s talk");
        var miraDecks = new DecksPage(miraPage);
        await miraDecks.GotoAsync();
        await miraDecks.PutInsideAsync(miraDecks.Row("Mira’s talk"), parentId);
        await Expect(miraDecks.SharedNotice).ToContainTextAsync("It’s inside “Team talks”.");

        // Alex opens it through their parent.
        var alexDeck = new DeckPage(Page);
        await Page.GotoAsync(DeckPage.PathFor(deckId));
        await Expect(alexDeck.Title).ToHaveTextAsync("Mira’s talk");

        var decks = new DecksPage(Page);
        await decks.GotoAsync();
        await decks.AskToDeleteAsync(decks.Row("Team talks"));
        await Expect(decks.DeleteDialog).ToContainTextAsync("1 deck inside belongs to someone else. It will be taken out, not deleted.");
        await decks.DeleteConfirm.ClickAsync();
        await Expect(decks.Empty).ToBeVisibleAsync();
        await Expect(decks.AnyRows).ToHaveCountAsync(0);
        // Restored, the parent comes back without Mira's deck: the delete took it out, not only hid its parent.
        var trash = new TrashDecksPage(Page);
        await decks.Trash.ClickAsync();
        await TrashDecksPage.Restore(trash.Row("Team talks")).ClickAsync();
        await trash.Confirm.ClickAsync();
        await Expect(Page).ToHaveURLAsync(new Regex($"{Regex.Escape(DeckPage.PathFor(parentId))}$"));
        await decks.GotoAsync();
        await Expect(decks.Row("Team talks")).ToBeVisibleAsync();
        await Expect(DecksPage.FamilyCount(decks.Row("Team talks"))).ToHaveCountAsync(0);
        await Expect(decks.AnyRows).ToHaveCountAsync(1);
        await Page.GotoAsync(DeckPage.PathFor(deckId));
        await Expect(alexDeck.Root).ToContainTextAsync("Deck not found");

        await miraDecks.GotoAsync();
        var kept = miraDecks.Row("Mira’s talk");
        await Expect(kept).ToBeVisibleAsync();
        await Expect(miraDecks.SharedRow("Team talks")).ToBeVisibleAsync();
        await Expect(DecksPage.FamilyCount(miraDecks.SharedRow("Team talks"))).ToHaveCountAsync(0);
        await Expect(miraDecks.AnyRows).ToHaveCountAsync(2);
        await Expect(DecksPage.HiddenParent(kept)).ToHaveCountAsync(0);
        await miraPage.GotoAsync(DeckPage.PathFor(deckId));
        await Expect(new DeckPage(miraPage).Title).ToHaveTextAsync("Mira’s talk");
    }

    [Test]
    public async Task Folders_WhenADeckIsDraggedIntoOne_ShouldStayThereAfterAReload()
    {
        await SignIn.AsAsync(Page, TestUser.NewApproved());
        await CreateDeckAsync(Page, "Quarterly review");
        await CreateDeckAsync(Page, "Scratch notes");
        var decks = new DecksPage(Page);
        await decks.GotoAsync();
        await decks.CreateFolderAsync("Leadership");
        await Expect(decks.FolderOption("Leadership")).ToHaveTextAsync("Leadership0");
        await decks.FolderOption("All decks").ClickAsync();
        await Expect(decks.Rows).ToHaveCountAsync(2);

        await decks.DragAsync(decks.Row("Quarterly review"), decks.FolderOption("Leadership"));
        await Expect(decks.FolderOption("Leadership")).ToHaveTextAsync("Leadership1");

        await Page.ReloadAsync();
        await Expect(decks.FolderOption("Leadership")).ToHaveTextAsync("Leadership1");
        await Expect(decks.FolderOption("No folder")).ToHaveTextAsync("No folder1");
        await decks.FolderOption("Leadership").ClickAsync();
        await Expect(decks.Row("Quarterly review")).ToBeVisibleAsync();
        await Expect(decks.Rows).ToHaveCountAsync(1);
    }

    private static async Task<string> CreateDeckAsync(IPage page, string title)
    {
        var response = await page.APIRequest.PostAsync("/api/decks", Body(new { title }));
        response.Status.ShouldBe(201, await response.TextAsync());
        return JsonDocument.Parse(await response.TextAsync()).RootElement.GetProperty("id").GetString()!;
    }

    // Names one person on the deck, with "read" or "write".
    private static async Task ShareAsync(IPage page, string deckId, TestUser person, string access)
    {
        var update = new { level = "named", people = new[] { new { email = person.Email, access } } };
        var response = await page.APIRequest.PutAsync($"/api/decks/{deckId}/sharing", Body(update));
        response.Status.ShouldBe(200, await response.TextAsync());
    }

    // Puts a deck that is in no parent inside one.
    private static async Task MoveAsync(IPage page, string deckId, string parentId)
    {
        var move = new { parentId, folderId = (string?)null, fromParentId = (string?)null };
        var response = await page.APIRequest.PutAsync($"/api/decks/{deckId}/parent", Body(move));
        response.Status.ShouldBe(200, await response.TextAsync());
    }

    private static APIRequestContextOptions Body(object body) => new()
    {
        DataObject = body,
        Headers = new Dictionary<string, string> { ["Origin"] = AcceptanceApp.BaseUrl },
    };
}
