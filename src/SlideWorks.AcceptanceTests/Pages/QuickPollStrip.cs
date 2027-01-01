namespace SlideWorks.AcceptanceTests.Pages;

// The phone remote's quick poll strip (SW-619). One member for every id in
// src/SlideWorks.Client/src/quickPolls/remote/testIds.ts (QUICK_STRIP_TEST_IDS), and the save form's, which are the
// panel's. A failed call's message is the remote's own (speaker-error).
public sealed class QuickPollStrip(IPage page)
{
    public ILocator Root => page.GetByTestId("quick-poll-strip");

    // "Quick poll open · 31 answers": a tap folds or opens the strip.
    public ILocator Fold => Root.GetByTestId("quick-strip-fold");

    public ILocator Result => Root.GetByTestId("quick-strip-result");

    // A word cloud's words or a short text's answers: each one, its Hide or Restore, and the line while there is none.
    public ILocator Entries => Root.GetByTestId("quick-strip-entries");

    public ILocator Entry => Root.GetByTestId("quick-strip-entry");

    public ILocator EntryToggle => Root.GetByTestId("quick-strip-entry-toggle");

    public ILocator NoEntries => Root.GetByTestId("quick-strip-no-entries");

    public ILocator Close => Root.GetByTestId("quick-strip-close");

    public ILocator Reveal => Root.GetByTestId("quick-strip-reveal");

    public ILocator Size => Root.GetByTestId("quick-strip-size");

    public ILocator Back => Root.GetByTestId("quick-strip-back");

    public ILocator NewRound => Root.GetByTestId("quick-strip-new-round");

    public ILocator Save => Root.GetByTestId("quick-strip-save");

    // "Saved for later", where Save was.
    public ILocator Saved => Root.GetByTestId("quick-strip-saved");

    public ILocator SaveQuestion => Root.GetByTestId("quick-panel-save-question");

    public ILocator SaveConfirm => Root.GetByTestId("quick-panel-save-confirm");

    public ILocator SaveCancel => Root.GetByTestId("quick-panel-save-cancel");

    public ILocator SaveBlank => Root.GetByTestId("quick-panel-save-blank");

    // Why a save failed, by the form's field.
    public ILocator SaveError => Root.GetByTestId("quick-strip-save-error");
}
