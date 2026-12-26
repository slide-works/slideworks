namespace SlideWorks.AcceptanceTests.Pages;

// The ring on the big screen. One member for every id of SLIDE_CLOCK_TEST_IDS in
// src/SlideWorks.Client/src/time/testIds.ts; add one there and here together. Both are absent without a limit.
public sealed class SlideClock(IPage page)
{
    public ILocator Ring => page.GetByTestId("slide-clock-ring");

    // The whole seconds in the ring.
    public ILocator Seconds => page.GetByTestId("slide-clock-seconds");
}
