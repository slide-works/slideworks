namespace SlideWorks.AcceptanceTests.Pages;

// The phone remote's Ask the room sheet (SW-619). One member for every id in
// src/SlideWorks.Client/src/quickPolls/remote/testIds.ts (ASK_SHEET_TEST_IDS and askTileTestId).
public sealed class QuickPollSheet(IPage page)
{
    public ILocator Root => page.GetByTestId("quick-ask-sheet");

    public ILocator Cancel => Root.GetByTestId("quick-sheet-cancel");

    public ILocator Question => Root.GetByTestId("quick-sheet-question");

    // Why a start was refused; absent when nothing failed.
    public ILocator Error => Root.GetByTestId("quick-sheet-error");

    // A tap starts it. The preset is its wire name, such as yesNo.
    public ILocator Preset(string preset) => Root.GetByTestId($"quick-sheet-preset-{preset}");
}
