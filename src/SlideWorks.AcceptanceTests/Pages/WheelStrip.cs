namespace SlideWorks.AcceptanceTests.Pages;

// The wheel's strip on the presenter's phone remote (SW-623 C9). Absent (Root has a count of 0) where the slide on
// screen isn't a wheel. One member for every id in src/SlideWorks.Client/src/wheel/remote/testIds.ts; add one there and
// here together.
public sealed class WheelStrip(IPage page)
{
    public ILocator Root => page.GetByTestId("wheel-strip");

    // "Wheel · 12 on it", "Wheel · Spinning" or "Wheel · Noor". The strip starts folded to it, with the buttons absent
    // until it is tapped.
    public ILocator Fold => Root.GetByTestId("wheel-strip-fold");

    public async Task UnfoldAsync()
    {
        if (await Fold.GetAttributeAsync("aria-expanded") == "false")
        {
            await Fold.ClickAsync();
        }
    }

    // Spin, or Spin again.
    public ILocator Spin => Root.GetByTestId("wheel-strip-spin");

    // "Keep Noor in" or "Keep it in"
    public ILocator KeepIn => Root.GetByTestId("wheel-strip-keep-in");

    // "Take Noor off" or "Take it off"
    public ILocator TakeOff => Root.GetByTestId("wheel-strip-take-off");

    public ILocator PutAllBack => Root.GetByTestId("wheel-strip-put-all-back");

    // "Who is on the wheel": in the open strip, it opens and closes the list, which starts closed.
    public ILocator Who => Root.GetByTestId("wheel-strip-who");

    // One per entry, in list order: "✓ Noor", "Noor · just picked", "Noor · picked", or "Noor" once switched off. The
    // one just picked is not a button.
    public ILocator Ticks => Root.GetByTestId("wheel-strip-ticks").GetByTestId("wheel-panel-tick");
}
