using System.Text.RegularExpressions;
using SlideWorks.AcceptanceTests.Pages;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.AcceptanceTests.Journeys;

public partial class RestoreDeckJourney : AcceptanceTest
{
    [Test]
    public async Task RestoreDeck_WhenOwnerCancelsThenConfirms_ShouldKeepInTrashThenRecoverTheDeck()
    {
        const string title = "Recover planning draft";
        var decks = new DecksPage(Page);
        var deck = new DeckPage(Page);
        var trash = new TrashDecksPage(Page);
        await SignIn.AsAsync(Page, TestUser.NewApproved());
        await decks.GotoAsync();
        await decks.CreateDeckAsync(title);
        await Expect(Page).ToHaveURLAsync(DeckPageUrl());
        await Expect(deck.Title).ToHaveTextAsync(title);
        var deckId = DeckPageUrl().Match(Page.Url).Groups["id"].Value;
        await deck.Delete.ClickAsync();
        await Expect(deck.DeleteDialog).ToBeVisibleAsync();
        await deck.DeleteConfirm.ClickAsync();
        await Expect(decks.Library).ToBeVisibleAsync();
        await Expect(decks.Row(title)).ToHaveCountAsync(0);
        await decks.Trash.ClickAsync();
        await Expect(trash.Row(title)).ToBeVisibleAsync();

        await TrashDecksPage.Restore(trash.Row(title)).ClickAsync();
        await Expect(trash.Dialog).ToBeVisibleAsync();
        await Expect(trash.Dialog).ToHaveAccessibleNameAsync($"Restore \"{title}\"?");
        await Expect(trash.Dialog).ToContainTextAsync("Restoring also restores this deck’s previous sharing and links.");
        await Expect(trash.Cancel).ToHaveTextAsync("Cancel");
        await Expect(trash.Cancel).ToBeFocusedAsync();
        await trash.Cancel.ClickAsync();
        await Expect(trash.Dialog).ToHaveCountAsync(0);
        await Expect(trash.Row(title)).ToBeVisibleAsync();
        await Page.ReloadAsync();
        await Expect(trash.Row(title)).ToBeVisibleAsync();

        await TrashDecksPage.Restore(trash.Row(title)).ClickAsync();
        await Expect(trash.Dialog).ToBeVisibleAsync();
        await Expect(trash.Dialog).ToHaveAccessibleNameAsync($"Restore \"{title}\"?");
        await Expect(trash.Dialog).ToContainTextAsync("Restoring also restores this deck’s previous sharing and links.");
        await trash.Confirm.ClickAsync();
        await Expect(Page).ToHaveURLAsync(new Regex($"{Regex.Escape(DeckPage.PathFor(deckId))}$"));
        await Expect(deck.Title).ToHaveTextAsync(title);
        await Expect(deck.SlideCount).ToHaveTextAsync("0 slides");
        await Page.ReloadAsync();
        await Expect(deck.Title).ToHaveTextAsync(title);
        await decks.GotoAsync();
        await Expect(decks.Row(title)).ToBeVisibleAsync();
        await decks.Trash.ClickAsync();
        await Expect(trash.Empty).ToBeVisibleAsync();
        await Expect(trash.Row(title)).ToHaveCountAsync(0);
        await Page.ReloadAsync();
        await Expect(trash.Empty).ToBeVisibleAsync();
        await Expect(trash.Row(title)).ToHaveCountAsync(0);
    }

    [GeneratedRegex(@"/decks/(?<id>[0-9A-Za-z]{12})$")]
    private static partial Regex DeckPageUrl();
}
