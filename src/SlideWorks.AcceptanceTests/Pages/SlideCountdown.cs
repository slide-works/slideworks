namespace SlideWorks.AcceptanceTests.Pages;

// The countdown's ring on a slide with a timer (SW-614 C5). One member for every id in
// src/SlideWorks.Client/src/countdown/slides/testIds.ts; add one there and here together. The deck page's and the
// player's slides are all in the DOM, so scope Root to one slide.
public sealed class SlideCountdown(ILocator slide)
{
    public ILocator Root => slide.GetByTestId("slide-countdown");

    // "18:42", or "Time’s up"
    public ILocator Time => Root.GetByTestId("slide-countdown-time");

    // The line under the ring: the label, then the state.
    public ILocator Line => Root.GetByTestId("slide-countdown-line");

    public ILocator Label => Root.GetByTestId("slide-countdown-label");

    // "paused" or "last minute"
    public ILocator State => Root.GetByTestId("slide-countdown-state");
}
