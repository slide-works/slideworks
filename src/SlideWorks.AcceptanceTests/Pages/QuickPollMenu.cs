namespace SlideWorks.AcceptanceTests.Pages;

// The presenter window's Ask the room menu (SW-619), a sheet on a tablet. One member for every id in
// src/SlideWorks.Client/src/quickPolls/presenter/testIds.ts (ASK_MENU_TEST_IDS and the per-preset and per-option ids).
// Keys 1 to 8 start a preset; Enter in a field returns to the list.
public sealed class QuickPollMenu(IPage page)
{
    public ILocator Root => page.GetByTestId("quick-ask-menu");

    public ILocator Presets => Root.GetByTestId("quick-ask-presets");

    public ILocator Question => Root.GetByTestId("quick-ask-question");

    public ILocator Lowest => Root.GetByTestId("quick-ask-lowest");

    public ILocator Highest => Root.GetByTestId("quick-ask-highest");

    public ILocator HideResults => Root.GetByTestId("quick-ask-hide");

    // Why Hide results is not for Word cloud and Short text.
    public ILocator HideResultsOff => Root.GetByTestId("quick-ask-hide-off");

    public ILocator Error => Root.GetByTestId("quick-ask-error");

    // A range field holds something that is not a whole number.
    public ILocator NotWhole => Root.GetByTestId("quick-ask-not-whole");

    // On a tablet only.
    public ILocator Close => Root.GetByTestId("quick-ask-close");

    // yesNo, yesNoNotSure, agree, rating, abcd, number, cloud or text.
    public ILocator Preset(string preset) => Root.GetByTestId($"quick-ask-preset-{preset}");

    // An A to D text field, from 0.
    public ILocator Option(int position) => Root.GetByTestId($"quick-ask-option-{position}");
}
