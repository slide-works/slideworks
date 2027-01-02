namespace SlideWorks.AcceptanceTests.Pages;

// The presenter window's card of files to hand out. One member for every id of HAND_OUT_CARD_TEST_IDS in
// src/SlideWorks.Client/src/deckFiles/handout/testIds.ts; add one there and here together. All are absent with nothing now
// or ahead.
public sealed class HandOutCard(IPage page)
{
    public ILocator Card => page.GetByTestId("hand-out-card");

    // One file's row, now or ahead.
    public ILocator Files => page.GetByTestId("hand-out-card-file");

    public ILocator File(string name) => Files.Filter(new() { HasText = name });

    // "Hand out now", "Next slide" or "In 2 slides".
    public ILocator When(string name) => File(name).GetByTestId("hand-out-card-when");

    public ILocator Name(string name) => File(name).GetByTestId("hand-out-card-name");

    public ILocator Note(string name) => File(name).GetByTestId("hand-out-card-note");

    public ILocator HandOut(string name) => File(name).GetByTestId("hand-out-card-press");

    // "✓ On the audience's phones".
    public ILocator Given(string name) => File(name).GetByTestId("hand-out-card-given");

    // "Works once the session is live."
    public ILocator NotLive(string name) => File(name).GetByTestId("hand-out-card-not-live");

    // "On paper.", for a presenters-only file.
    public ILocator Paper(string name) => File(name).GetByTestId("hand-out-card-paper");

    // Why the press failed.
    public ILocator Message(string name) => File(name).GetByTestId("hand-out-card-message");
}
