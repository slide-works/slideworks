namespace SlideWorks.AcceptanceTests.Pages;

// The phone remote's strip of files to hand out. One member for every id of HAND_OUT_STRIP_TEST_IDS in
// src/SlideWorks.Client/src/deckFiles/handout/testIds.ts; add one there and here together. All are absent with nothing now
// or ahead.
public sealed class HandOutStrip(IPage page)
{
    public ILocator Strip => page.GetByTestId("hand-out-strip");

    public ILocator Fold => page.GetByTestId("hand-out-strip-fold");

    // A short screen starts with the strip folded, and with several files now their buttons are only in the open strip.
    public async Task UnfoldAsync()
    {
        if (await Fold.GetAttributeAsync("aria-expanded") == "false")
        {
            await Fold.ClickAsync();
        }
    }

    // One file's row, now or ahead.
    public ILocator Files => page.GetByTestId("hand-out-strip-file");

    public ILocator File(string name) => Files.Filter(new() { HasText = name });

    // "Hand out now", "Next slide" or "In 2 slides".
    public ILocator When(string name) => File(name).GetByTestId("hand-out-strip-when");

    public ILocator Name(string name) => File(name).GetByTestId("hand-out-strip-name");

    public ILocator Note(string name) => File(name).GetByTestId("hand-out-strip-note");

    public ILocator HandOut(string name) => File(name).GetByTestId("hand-out-strip-press");

    // "✓ On the audience's phones".
    public ILocator Given(string name) => File(name).GetByTestId("hand-out-strip-given");

    // "Works once the session is live."
    public ILocator NotLive(string name) => File(name).GetByTestId("hand-out-strip-not-live");

    // "On paper.", for a presenters-only file.
    public ILocator Paper(string name) => File(name).GetByTestId("hand-out-strip-paper");

    // Why the press failed.
    public ILocator Message(string name) => File(name).GetByTestId("hand-out-strip-message");
}
