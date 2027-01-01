namespace SlideWorks.AcceptanceTests.Pages;

// The quick poll over a slide on the big screen (SW-619 C6): pass the slide's locator, such as PlayerPage.Slide(2). One
// member for every id in src/SlideWorks.Client/src/quickPolls/screen/testIds.ts; add one there and here together.
public sealed class QuickPollOverlay(ILocator slide)
{
    // The big form over the slide.
    public ILocator Card => slide.GetByTestId("quick-screen-card");

    // The corner card after Make it small, and its one line of results.
    public ILocator Small => slide.GetByTestId("quick-screen-small");

    public ILocator Lead => slide.GetByTestId("quick-screen-lead");

    // "Quick poll · Pick one"
    public ILocator Kind => slide.GetByTestId("quick-screen-kind");

    public ILocator Question => slide.GetByTestId("quick-screen-question");

    // "Open" or "Closed · final result"
    public ILocator State => slide.GetByTestId("quick-screen-state");

    // "38 answers"
    public ILocator Answered => slide.GetByTestId("quick-screen-answered");

    // "Answer on your phone", while open.
    public ILocator Prompt => slide.GetByTestId("quick-screen-prompt");

    // "Results show when the poll closes"
    public ILocator HiddenNote => slide.GetByTestId("quick-screen-hidden-note");

    // A rating's average and a number's middle answer.
    public ILocator Average => slide.GetByTestId("quick-screen-average");

    public ILocator Middle => slide.GetByTestId("quick-screen-middle");

    // One for each bin somebody's number fell in, and the lowest and highest under them.
    public ILocator Bins => slide.GetByTestId("quick-screen-bin");

    public ILocator Axis => slide.GetByTestId("quick-screen-axis");

    // A word cloud's words and a short text's answers, and each one.
    public ILocator Words => slide.GetByTestId("quick-screen-words");

    public ILocator Word => slide.GetByTestId("quick-screen-word");

    public ILocator Answers => slide.GetByTestId("quick-screen-answers");

    public ILocator Answer => slide.GetByTestId("quick-screen-answer");

    // "Showing the latest 12 of 200", when not every answer has room.
    public ILocator Latest => slide.GetByTestId("quick-screen-latest");

    // By the row's 0-based position: an answer, or a rating's step from the highest.
    public ILocator Row(int position) => slide.GetByTestId($"quick-screen-row-{position}");

    public ILocator Bar(int position) => slide.GetByTestId($"quick-screen-bar-{position}");

    public ILocator Percent(int position) => slide.GetByTestId($"quick-screen-percent-{position}");
}
