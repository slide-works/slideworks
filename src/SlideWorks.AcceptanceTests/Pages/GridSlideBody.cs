namespace SlideWorks.AcceptanceTests.Pages;

// The body of a 2x2 grid slide (SW-10, C7) inside one slide: pass the slide's locator, such as PlayerPage.Slide(2). One
// member for every id in src/SlideWorks.Client/src/questions/slides/grid/testIds.ts; add one there and here together.
// Per-idea members take the idea's 0-based written position.
public sealed class GridSlideBody(ILocator slide)
{
    public ILocator Plot => slide.GetByTestId("grid-slide-plot");

    public ILocator Dots => slide.GetByTestId("grid-slide-dot");

    public ILocator Idea(int position) => slide.GetByTestId($"grid-slide-idea-{position}");

    // The faint dots of one idea.
    public ILocator DotsOf(int position) => slide.GetByTestId($"grid-slide-dots-{position}");

    // The numbered average, and the line back to its true spot when the disc had to move.
    public ILocator Disc(int position) => slide.GetByTestId($"grid-slide-disc-{position}");

    public ILocator Line(int position) => slide.GetByTestId($"grid-slide-line-{position}");
}
