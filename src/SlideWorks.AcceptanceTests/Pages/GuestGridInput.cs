namespace SlideWorks.AcceptanceTests.Pages;

// A 2x2 grid's input on a guest's phone (SW-10), inside GuestQuestionCard, around the PlacePad. One member for every id
// in src/SlideWorks.Client/src/questions/guest/grid/testIds.ts; add one there and here together.
public sealed class GuestGridInput(IPage page)
{
    public ILocator Input => page.GetByTestId("grid-input");

    // The idea being placed: its number, its words and "1 of 4".
    public ILocator Number => page.GetByTestId("grid-input-number");
    public ILocator Idea => page.GetByTestId("grid-input-idea");
    public ILocator Count => page.GetByTestId("grid-input-count");

    public ILocator Previous => page.GetByTestId("grid-input-previous");
    public ILocator Next => page.GetByTestId("grid-input-next");

    // "Your ideas", and the idea the sliders stand for, on a grid that was sent.
    public ILocator Yours => page.GetByTestId("grid-input-yours");
    public ILocator Shown => page.GetByTestId("grid-input-shown");

    // One per idea placed.
    public ILocator Marks => page.GetByTestId("grid-input-mark");

    // The labels of the two axes' ends.
    public ILocator Top => page.GetByTestId("grid-input-top");
    public ILocator Bottom => page.GetByTestId("grid-input-bottom");
    public ILocator Left => page.GetByTestId("grid-input-left");
    public ILocator Right => page.GetByTestId("grid-input-right");

    // What a screen reader hears when the idea changes.
    public ILocator Announce => page.GetByTestId("grid-input-announce");
}
