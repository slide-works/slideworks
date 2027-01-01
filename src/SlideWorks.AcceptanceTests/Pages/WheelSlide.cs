namespace SlideWorks.AcceptanceTests.Pages;

// The wheel layout (SW-623 C1). One member for every id in
// src/SlideWorks.Client/src/slides/layouts/wheelTestIds.ts; add one there and here together. The deck page's and the
// player's slides are all in the DOM, so scope Root to one slide.
public sealed class WheelSlide(ILocator slide)
{
    public ILocator Root => slide.GetByTestId("layout-wheel");

    public ILocator Headline => Root.GetByTestId("wheel-headline");

    // The wheel's place
    public ILocator Drawing => Root.GetByTestId("wheel-drawing");
}
