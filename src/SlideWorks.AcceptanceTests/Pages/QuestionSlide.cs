namespace SlideWorks.AcceptanceTests.Pages;

// A question's slide (SW-10, C7) inside one slide: pass the slide's locator, such as PlayerPage.Slide(2). One member for
// every id in src/SlideWorks.Client/src/questions/slides/testIds.ts; add one there and here together. Per-row members
// take the text's 0-based written position, which stays with the row when it moves.
public sealed class QuestionSlide(ILocator slide)
{
    // A display: contents wrapper inside the layout's root, with no box of its own.
    public ILocator Root => slide.GetByTestId("question-slide");

    public ILocator Join => slide.GetByTestId("question-slide-join");

    // "Scales · 1 to 5"
    public ILocator Kicker => slide.GetByTestId("question-slide-kicker");

    public ILocator Question => slide.GetByTestId("question-slide-question");

    public ILocator Rows => slide.GetByTestId("question-slide-rows");

    // The rows and what is drawn under them.
    public ILocator Block => slide.GetByTestId("question-slide-block");

    // "Not open yet", "Open" or "Closed"
    public ILocator State => slide.GetByTestId("question-slide-state");

    // "38 answers"
    public ILocator Answered => slide.GetByTestId("question-slide-answered");

    // "Results show when the question closes"
    public ILocator HiddenNote => slide.GetByTestId("question-slide-hidden-note");

    // "Average points per person", "Total votes" or a settled tie.
    public ILocator Note => slide.GetByTestId("question-slide-note");

    // "Round 2"
    public ILocator Round => slide.GetByTestId("question-slide-round");

    public ILocator Row(int position) => slide.GetByTestId($"question-slide-row-{position}");

    public ILocator Place(int position) => slide.GetByTestId($"question-slide-place-{position}");

    public ILocator Track(int position) => slide.GetByTestId($"question-slide-track-{position}");

    public ILocator Bar(int position) => slide.GetByTestId($"question-slide-bar-{position}");

    public ILocator Value(int position) => slide.GetByTestId($"question-slide-value-{position}");
}
