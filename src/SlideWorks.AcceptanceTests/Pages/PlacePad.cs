namespace SlideWorks.AcceptanceTests.Pages;

// The pad a guest places things on (SW-10), inside GuestQuestionCard. One member for every id in
// src/SlideWorks.Client/src/questions/guest/pad/testIds.ts; add one there and here together.
public sealed class PlacePad(IPage page)
{
    // The pad and its two sliders.
    public ILocator Root => page.GetByTestId("place-pad");

    // What takes a finger, and the box the values are measured on.
    public ILocator Surface => page.GetByTestId("place-pad-surface");
    public ILocator Box => page.GetByTestId("place-pad-box");

    public ILocator Across => page.GetByTestId("place-pad-across");
    public ILocator Up => page.GetByTestId("place-pad-up");
}
