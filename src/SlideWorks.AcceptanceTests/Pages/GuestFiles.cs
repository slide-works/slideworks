namespace SlideWorks.AcceptanceTests.Pages;

// A deck's files on a guest's phone. One member for every id of GUEST_FILE_TEST_IDS in
// src/SlideWorks.Client/src/deckFiles/guest/testIds.ts; add one there and here together. All are absent without a file.
public sealed class GuestFiles(IPage page)
{
    // The tab is there only once the room has a file for the audience.
    public ILocator Tab => page.GetByTestId("guest-files-tab");

    public ILocator TabBadge => page.GetByTestId("guest-files-tab-badge");

    public ILocator Panel => page.GetByTestId("guest-files-panel");

    // "For this slide", under the slide.
    public ILocator Card => page.GetByTestId("guest-files-card");

    // Where focus lands when the tab a guest was on goes and the tab bar with it.
    public ILocator SlideStart => page.GetByTestId("guest-files-slide-start");

    public ILocator List => page.GetByTestId("guest-files");

    public ILocator Rows => page.GetByTestId("guest-file");

    public ILocator Row(string name) => Rows.Filter(new() { HasText = name });

    public ILocator Kind(string name) => Row(name).GetByTestId("guest-file-kind");

    public ILocator Name(string name) => Row(name).GetByTestId("guest-file-name");

    public ILocator Size(string name) => Row(name).GetByTestId("guest-file-size");

    // A link in a browser, a button in the app.
    public ILocator Get(string name) => Row(name).GetByTestId("guest-file-get");

    // "That file is no longer available.", or why the app got no link.
    public ILocator Error(string name) => Row(name).GetByTestId("guest-file-error");

    // Reads the list again when it couldn't be loaded.
    public ILocator Retry => page.GetByTestId("guest-files-retry");
}
