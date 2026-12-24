namespace SlideWorks.AcceptanceTests.Pages;

// The body of a scales slide (SW-10, C7) inside one slide: pass the slide's locator, such as PlayerPage.Slide(2). One
// member for every id in src/SlideWorks.Client/src/questions/slides/scales/testIds.ts; add one there and here together.
// The rows themselves are QuestionSlide's. Per-row members take the statement's 0-based written position.
public sealed class ScalesSlideBody(ILocator slide)
{
    // The axis and the dots of the steps, once somebody answered.
    public ILocator Drawing(int position) => Row(position).GetByTestId("scales-slide-drawing");

    public ILocator Curve(int position) => Row(position).GetByTestId("scales-slide-curve");

    public ILocator Average(int position) => Row(position).GetByTestId("scales-slide-average");

    // "1 · Not at all" and "Completely · 5", under the tracks.
    public ILocator Ends => slide.GetByTestId("scales-slide-ends");

    private ILocator Row(int position) => slide.GetByTestId($"question-slide-row-{position}");
}
