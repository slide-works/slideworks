namespace SlideWorks.AcceptanceTests.Pages;

// The timer layout (SW-614 C5). One member for every id in
// src/SlideWorks.Client/src/slides/layouts/timerTestIds.ts; add one there and here together. The deck page's and the
// player's slides are all in the DOM, so scope Root to one slide.
public sealed class TimerSlide(ILocator slide)
{
    public ILocator Root => slide.GetByTestId("layout-timer");

    public ILocator Headline => Root.GetByTestId("timer-headline");

    // The digits and the bar; its accessible name says the time.
    public ILocator Clock => Root.GetByTestId("timer-clock");

    // "18:42", or "Time’s up"
    public ILocator Time => Root.GetByTestId("timer-time");

    public ILocator Paused => Root.GetByTestId("timer-paused");

    public ILocator Bar => Root.GetByTestId("timer-bar");

    // The instruction, or at zero the done line
    public ILocator Line => Root.GetByTestId("timer-line");
}
