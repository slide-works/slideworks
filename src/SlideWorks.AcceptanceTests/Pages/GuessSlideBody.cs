namespace SlideWorks.AcceptanceTests.Pages;

// The body of a guess slide (SW-10, C7) inside one slide: pass the slide's locator, such as PlayerPage.Slide(2). One
// member for every id in src/SlideWorks.Client/src/questions/slides/guess/testIds.ts; add one there and here together.
public sealed class GuessSlideBody(ILocator slide)
{
    // "Guess on your phone, from 0 to 500", while there is nothing to draw.
    public ILocator Invite => slide.GetByTestId("guess-slide-invite");

    // "Middle guess: 156"
    public ILocator Middle => slide.GetByTestId("guess-slide-middle");

    // One for each bin somebody guessed in.
    public ILocator Bars => slide.GetByTestId("guess-slide-bar");

    public ILocator Axis => slide.GetByTestId("guess-slide-axis");

    public ILocator Ticks => slide.GetByTestId("guess-slide-tick");

    // The line at the real number, once the answer is shown.
    public ILocator Line => slide.GetByTestId("guess-slide-line");

    // The real number and its words.
    public ILocator Real => slide.GetByTestId("guess-slide-real");
}
