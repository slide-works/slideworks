namespace SlideWorks.AcceptanceTests.Pages;

// What the wheel slide draws (SW-623 C8). One member for every id in
// src/SlideWorks.Client/src/slides/wheel/testIds.ts; add one there and here together. Scope Root to one slide.
public sealed class SlideWheel(ILocator slide)
{
    // The part that turns
    public ILocator Turning => slide.GetByTestId("wheel-turning");

    public ILocator Slices => slide.GetByTestId("wheel-slice");

    // The light line round the picked slice, once the wheel has stopped
    public ILocator Outline => slide.GetByTestId("wheel-outline");

    public ILocator Pointer => slide.GetByTestId("wheel-pointer");

    // The count, "Spinning", or the pick
    public ILocator Result => slide.GetByTestId("wheel-result");

    public ILocator Picked => slide.GetByTestId("wheel-picked");

    public ILocator Before => slide.GetByTestId("wheel-before");
}
