namespace SlideWorks.AcceptanceTests.Pages;

// The countdown's panel in the presenter window (SW-614 C6) and its tool in the bar. One member for every id in
// src/SlideWorks.Client/src/countdown/presenter/testIds.ts; add one there and here together.
public sealed class CountdownPanel(IPage page)
{
    public ILocator Root => page.GetByTestId("countdown-panel");

    // "Countdown"
    public ILocator Heading => Root.GetByTestId("countdown-panel-heading");

    // "Ready", "Running", "Paused", "Last minute" or "Time’s up"
    public ILocator Chip => Root.GetByTestId("countdown-panel-chip");

    // "Lab 1 · 25 min" or "Lab 1 · on slide 8"
    public ILocator Right => Root.GetByTestId("countdown-panel-right");

    public ILocator Time => Root.GetByTestId("countdown-panel-time");

    // "from the slide" or "of 25 min"
    public ILocator Under => Root.GetByTestId("countdown-panel-under");

    // Start, or Resume while paused.
    public ILocator Start => Root.GetByTestId("countdown-panel-start");

    public ILocator Pause => Root.GetByTestId("countdown-panel-pause");

    public ILocator Subtract => Root.GetByTestId("countdown-panel-subtract");

    public ILocator Add => Root.GetByTestId("countdown-panel-add");

    public ILocator Reset => Root.GetByTestId("countdown-panel-reset");

    public ILocator Clear => Root.GetByTestId("countdown-panel-clear");

    // "End Lab 1 and start it"
    public ILocator Replace => Root.GetByTestId("countdown-panel-replace");

    // "This slide has its own countdown, 4 min."
    public ILocator Waiting => Root.GetByTestId("countdown-panel-waiting");

    public ILocator Note => Root.GetByTestId("countdown-panel-note");

    // "The big screen can’t play the chime yet. Click on it once."
    public ILocator Sound => Root.GetByTestId("countdown-panel-sound");

    // "C start or pause"
    public ILocator Keys => Root.GetByTestId("countdown-panel-keys");

    public ILocator Error => Root.GetByTestId("countdown-panel-error");

    // In the tool bar, only for a deck with a timer.
    public ILocator Tool => page.GetByTestId("presenter-tool-countdown");
}
