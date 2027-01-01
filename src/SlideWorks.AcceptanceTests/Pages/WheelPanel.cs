namespace SlideWorks.AcceptanceTests.Pages;

// The wheel's panel in the presenter window (SW-623 C9). One member for every id in
// src/SlideWorks.Client/src/wheel/presenter/testIds.ts; add one there and here together.
public sealed class WheelPanel(IPage page)
{
    public ILocator Root => page.GetByTestId("wheel-panel");

    // "Wheel"
    public ILocator Heading => Root.GetByTestId("wheel-panel-heading");

    // "Ready", "Spinning", "Landed", "One left" or "Offline"
    public ILocator Chip => Root.GetByTestId("wheel-panel-chip");

    // "10 of 12 on the wheel"
    public ILocator Count => Root.GetByTestId("wheel-panel-count");

    // "Not spun yet", "…" or the pick
    public ILocator Big => Root.GetByTestId("wheel-panel-big");

    // Spin, or Spin again.
    public ILocator Spin => Root.GetByTestId("wheel-panel-spin");

    // "Keep Noor in" or "Keep it in"
    public ILocator KeepIn => Root.GetByTestId("wheel-panel-keep-in");

    // "Take Noor off" or "Take it off"
    public ILocator TakeOff => Root.GetByTestId("wheel-panel-take-off");

    public ILocator PutAllBack => Root.GetByTestId("wheel-panel-put-all-back");

    public ILocator Ticks => Root.GetByTestId("wheel-panel-ticks");

    // One per entry, in list order. The pick that just landed is not a button.
    public ILocator Tick => Root.GetByTestId("wheel-panel-tick");

    public ILocator Note => Root.GetByTestId("wheel-panel-note");

    public ILocator Error => Root.GetByTestId("wheel-panel-error");
}
