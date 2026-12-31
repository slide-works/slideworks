namespace SlideWorks.AcceptanceTests.Pages;

// The deck page's "Quick polls from your last talk" card (SW-619), for a person who can present the deck. One member for
// every id in src/SlideWorks.Client/src/quickPolls/deck/testIds.ts; add one there and here together.
public sealed class QuickPollsCard(IPage page)
{
    public ILocator Root => page.GetByTestId("quick-polls-card");

    // When the talk was, and how many joined.
    public ILocator Played => Root.GetByTestId("quick-polls-played");

    // After Try again, when the last talk had none.
    public ILocator None => Root.GetByTestId("quick-polls-none");

    public ILocator LoadError => Root.GetByTestId("quick-polls-load-error");

    public ILocator Retry => Root.GetByTestId("quick-polls-retry");

    // One per quick poll, in the order asked.
    public ILocator Rows => Root.GetByTestId("quick-polls-row");

    // A row's question, or "No question typed".
    public ILocator Question => Root.GetByTestId("quick-polls-question");

    // A row's preset, slide, answers and summary.
    public ILocator Details => Root.GetByTestId("quick-polls-details");

    // A row's "Save as slide".
    public ILocator Save => Root.GetByTestId("quick-polls-save");

    // "Now slide 12" or "Added when the talk ends".
    public ILocator Saved => Root.GetByTestId("quick-polls-saved");

    // The form a poll with no question opens, and what is in it.
    public ILocator Form => Root.GetByTestId("quick-polls-form");

    public ILocator Input => Root.GetByTestId("quick-polls-input");

    public ILocator Blank => Root.GetByTestId("quick-polls-blank");

    public ILocator Confirm => Root.GetByTestId("quick-polls-confirm");

    public ILocator Cancel => Root.GetByTestId("quick-polls-cancel");

    public ILocator SaveError => Root.GetByTestId("quick-polls-save-error");
}
