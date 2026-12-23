using System.Text.RegularExpressions;
using SlideWorks.AcceptanceTests.Pages;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.AcceptanceTests.Journeys;

public partial class DeleteDeckJourney : AcceptanceTest
{
    [Test]
    public async Task DeleteDeck_WhenOwnerCancelsThenConfirms_ShouldKeepThenRemoveTheDeck()
    {
        const string title = "Planning draft";
        var decks = new DecksPage(Page);
        var deck = new DeckPage(Page);
        await SignIn.AsAsync(Page, TestUser.NewApproved());
        await decks.GotoAsync();
        await decks.CreateDeckAsync(title);
        await Expect(Page).ToHaveURLAsync(DeckPageUrl());
        await Expect(deck.Title).ToHaveTextAsync(title);
        await Expect(deck.SlideCount).ToHaveTextAsync("0 slides");
        var deckId = DeckPageUrl().Match(Page.Url).Groups["id"].Value;

        await deck.Delete.ClickAsync();
        await Expect(deck.DeleteDialog).ToBeVisibleAsync();
        await Expect(deck.DeleteDialog).ToHaveAccessibleNameAsync($"Delete \"{title}\"?");
        await Expect(deck.DeleteCancel).ToHaveTextAsync("Cancel");
        await Expect(deck.DeleteCancel).ToBeFocusedAsync();
        await deck.DeleteCancel.ClickAsync();
        await Expect(deck.DeleteDialog).ToHaveCountAsync(0);
        await Expect(deck.Title).ToHaveTextAsync(title);

        await decks.GotoAsync();
        await Expect(decks.Row(title)).ToBeVisibleAsync();
        await deck.GotoAsync(deckId);
        await Expect(deck.Title).ToHaveTextAsync(title);
        await deck.Delete.ClickAsync();
        await Expect(deck.DeleteDialog).ToBeVisibleAsync();
        await Expect(deck.DeleteCancel).ToBeFocusedAsync();

        await deck.DeleteConfirm.ClickAsync();
        await Expect(Page).ToHaveURLAsync(new Regex($"{Regex.Escape(DecksPage.PATH)}$"));
        await Expect(decks.Library).ToBeVisibleAsync();
        await Expect(decks.Row(title)).ToHaveCountAsync(0);
        await Expect(decks.Empty).ToBeVisibleAsync();
        await Page.ReloadAsync();
        await Expect(decks.Library).ToBeVisibleAsync();
        await Expect(decks.Row(title)).ToHaveCountAsync(0);
        await Expect(decks.Empty).ToBeVisibleAsync();

        await deck.GotoAsync(deckId);
        await Expect(deck.NotFound).ToHaveTextAsync("Deck not found");
        await Expect(deck.Title).ToHaveCountAsync(0);
        await Expect(deck.Delete).ToHaveCountAsync(0);
    }

    [GeneratedRegex(@"/decks/(?<id>[0-9A-Za-z]{12})$")]
    private static partial Regex DeckPageUrl();
}
