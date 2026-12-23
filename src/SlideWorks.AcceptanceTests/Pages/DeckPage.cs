namespace SlideWorks.AcceptanceTests.Pages;

// The deck page at /decks/{id}, inside the signed-in shell: the slide grid as thumbnails, the selected slide's notes
// and link, the activity log, Share and Present.
public sealed class DeckPage(IPage page)
{
    public static string PathFor(string deckId) => $"/decks/{deckId}";

    public ILocator Root => page.GetByTestId("deck-page");

    public ILocator Title => Root.GetByTestId("deck-title");

    public ILocator SlideCount => page.GetByTestId("deck-slide-count");

    public ILocator SharingLevel => page.GetByTestId("deck-sharing-level");

    public ILocator Thumbnails => page.GetByTestId("deck-thumb");

    public ILocator SelectedNumber => page.GetByTestId("selected-number");

    public ILocator SelectedLayout => page.GetByTestId("selected-layout");

    public ILocator SelectedNotes => page.GetByTestId("selected-notes");

    public ILocator SelectedLink => page.GetByTestId("selected-link");

    public ILocator ActivityRows => page.GetByTestId("deck-activity").GetByTestId("activity-row");

    public ILocator Share => page.GetByTestId("deck-share");

    public ILocator Delete => page.GetByTestId("deck-delete");

    public ILocator DeleteDialog => page.GetByTestId("deck-delete-dialog");

    public ILocator DeleteCancel => DeleteDialog.GetByTestId("deck-delete-cancel");

    public ILocator DeleteConfirm => DeleteDialog.GetByTestId("deck-delete-confirm");

    // "Can edit" or "Can view": shown only to a person the deck was shared with, never to its owner.
    public ILocator AccessBadge => page.GetByTestId("deck-access");

    public ILocator LookPanel => page.GetByTestId("look-panel");

    public ILocator Present => page.GetByTestId("deck-present");

    // The Present menu's arrow and its three items; the menu shows only to the deck's owner.
    public ILocator PresentMenu => page.GetByTestId("present-menu");

    public ILocator PresentMenuPlayer => page.GetByTestId("present-menu-player");

    public ILocator PresentMenuPresenterView => page.GetByTestId("present-menu-presenter-view");

    public ILocator PresentMenuPhone => page.GetByTestId("present-menu-phone");

    // The phone connect dialog from "Control from your phone": its QR code and the remote link as text.
    public ILocator PhoneConnect => page.GetByTestId("phone-connect");

    public ILocator PhoneConnectUrl => page.GetByTestId("phone-connect-url");

    public ILocator SharingDialog => page.GetByTestId("sharing-dialog");

    public ILocator NotFound => page.GetByTestId("deck-not-found");

    public ILocator Error => page.GetByTestId("deck-error");

    // The Look panel, shown only to the deck's owner.
    public LookPanel Look => new(page);

    // The thumbnail of slide {number}, counted from 1.
    public ILocator Thumbnail(int number) => Thumbnails.Nth(number - 1);

    // The problem count on slide {number}'s thumbnail, and the selected slide's Checks list.
    public ILocator ChecksBadge(int number) => Thumbnail(number).GetByTestId("slide-checks-badge");

    public ILocator ChecksList() => page.GetByTestId("slide-checks");

    public ILocator ChecksRows() => ChecksList().GetByTestId("slide-check");

    // The slide grid; data-checks-measured is "true" once the deck's checks have been measured, "false" while measuring.
    public ILocator ChecksMeasured() => page.GetByTestId("deck-thumbs");

    public async Task GotoAsync(string deckId) => await page.GotoAsync(PathFor(deckId));

    // Selects slide {number} in the grid, so its notes and link show beside it.
    public async Task SelectSlideAsync(int number) =>
        await Thumbnail(number).GetByTestId("deck-thumb-select").ClickAsync();

    // Opens the Present menu and saves the PDF; returns the download, whose suggested name is "<slug>.pdf".
    public async Task<IDownload> DownloadPdfAsync()
    {
        await PresentMenu.ClickAsync();
        return await page.RunAndWaitForDownloadAsync(
            async () => await page.GetByTestId("present-menu-pdf").ClickAsync(),
            new PageRunAndWaitForDownloadOptions { Timeout = 180_000 });
    }
}
