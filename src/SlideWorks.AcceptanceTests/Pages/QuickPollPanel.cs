namespace SlideWorks.AcceptanceTests.Pages;

// The presenter window's quick poll panel (SW-619). One member for every id in
// src/SlideWorks.Client/src/quickPolls/presenter/testIds.ts (QUICK_PANEL_TEST_IDS). Its bars are the poll panel's.
public sealed class QuickPollPanel(IPage page)
{
    public ILocator Root => page.GetByTestId("quick-poll-panel");

    public ILocator Bars => Root.GetByTestId("poll-panel-bars");

    public ILocator State => Root.GetByTestId("quick-panel-state");

    public ILocator AskedOn => Root.GetByTestId("quick-panel-asked-on");

    public ILocator Preset => Root.GetByTestId("quick-panel-preset");

    public ILocator Question => Root.GetByTestId("quick-panel-question");

    public ILocator Answered => Root.GetByTestId("quick-panel-answered");

    public ILocator Rate => Root.GetByTestId("quick-panel-rate");

    public ILocator Value => Root.GetByTestId("quick-panel-value");

    // A word cloud's words or a short text's answers: each one, its Hide or Restore, and the line while there is none.
    public ILocator Entries => Root.GetByTestId("quick-panel-entries");

    public ILocator Entry => Root.GetByTestId("quick-panel-entry");

    public ILocator EntryToggle => Root.GetByTestId("quick-panel-entry-toggle");

    // The entry that reads so, and its Hide or Restore.
    public ILocator EntryWith(string text) => Entry.Filter(new() { HasText = text });

    public ILocator ToggleOf(string text) => EntryWith(text).GetByTestId("quick-panel-entry-toggle");

    public ILocator NoEntries => Root.GetByTestId("quick-panel-no-entries");

    public ILocator Room => Root.GetByTestId("quick-panel-room");

    // A failed call's message; absent when nothing failed.
    public ILocator Error => Root.GetByTestId("quick-panel-error");

    public ILocator Close => Root.GetByTestId("quick-panel-close");

    public ILocator Reveal => Root.GetByTestId("quick-panel-reveal");

    public ILocator Size => Root.GetByTestId("quick-panel-size");

    public ILocator Back => Root.GetByTestId("quick-panel-back");

    public ILocator NewRound => Root.GetByTestId("quick-panel-new-round");

    public ILocator Save => Root.GetByTestId("quick-panel-save");

    public ILocator SaveQuestion => Root.GetByTestId("quick-panel-save-question");

    public ILocator SaveConfirm => Root.GetByTestId("quick-panel-save-confirm");

    public ILocator SaveCancel => Root.GetByTestId("quick-panel-save-cancel");

    // A question of spaces only.
    public ILocator SaveBlank => Root.GetByTestId("quick-panel-save-blank");
}
