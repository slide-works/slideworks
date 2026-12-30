namespace SlideWorks.AcceptanceTests.Pages;

// The countdown's strip on the presenter's phone remote (SW-614 C6). Absent (Root has a count of 0) where the presenter
// window would have no panel. One member for every id in
// src/SlideWorks.Client/src/countdown/remote/testIds.ts; add one there and here together.
public sealed class CountdownStrip(IPage page)
{
    public ILocator Root => page.GetByTestId("countdown-strip");

    // "Countdown · 18:42 left". The strip starts folded to it, with everything below absent until it is tapped.
    public ILocator Fold => Root.GetByTestId("countdown-strip-fold");

    public async Task UnfoldAsync()
    {
        if (await Fold.GetAttributeAsync("aria-expanded") == "false")
        {
            await Fold.ClickAsync();
        }
    }

    // "Ready", "Running", "Paused", "Last minute" or "Time’s up"
    public ILocator Chip => Root.GetByTestId("countdown-strip-chip");

    // "Lab 1 · 25 min" or "Lab 1 · on slide 8"
    public ILocator Right => Root.GetByTestId("countdown-strip-right");

    public ILocator Time => Root.GetByTestId("countdown-strip-time");

    // "from the slide" or "of 25 min"
    public ILocator Under => Root.GetByTestId("countdown-strip-under");

    // Start, or Resume while paused.
    public ILocator Start => Root.GetByTestId("countdown-strip-start");

    public ILocator Pause => Root.GetByTestId("countdown-strip-pause");

    public ILocator Subtract => Root.GetByTestId("countdown-strip-subtract");

    public ILocator Add => Root.GetByTestId("countdown-strip-add");

    public ILocator Reset => Root.GetByTestId("countdown-strip-reset");

    public ILocator Clear => Root.GetByTestId("countdown-strip-clear");

    // "End Lab 1 and start it"
    public ILocator Replace => Root.GetByTestId("countdown-strip-replace");

    // "This slide has its own countdown, 4 min."
    public ILocator Waiting => Root.GetByTestId("countdown-strip-waiting");

    public ILocator Note => Root.GetByTestId("countdown-strip-note");

    // "The big screen can’t play the chime yet. Click on it once.", in the open strip.
    public ILocator Sound => Root.GetByTestId("countdown-strip-sound");

    // The crossed-out speaker on the folded line, while the big screen can't play the chime.
    public ILocator SoundMark => Root.GetByTestId("countdown-strip-sound-mark");
}
