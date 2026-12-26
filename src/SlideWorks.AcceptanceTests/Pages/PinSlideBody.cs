namespace SlideWorks.AcceptanceTests.Pages;

// The body of a pin slide (SW-10, C7) inside one slide: pass the slide's locator, such as PlayerPage.Slide(3). One
// member for every id in src/SlideWorks.Client/src/questions/slides/pin/testIds.ts.
public sealed class PinSlideBody(ILocator slide)
{
    public ILocator Picture => slide.GetByTestId("pin-slide-picture");

    // The heat map over the picture, only while there are pins to show.
    public ILocator Heat => slide.GetByTestId("pin-slide-heat");

    // "38 pins" and the busiest part of the picture, for a screen reader.
    public ILocator Summary => slide.GetByTestId("pin-slide-summary");
}
