namespace SlideWorks.AcceptanceTests.Pages;

// A pin's input on a guest's phone (SW-10), inside GuestQuestionCard, around the PlacePad. One member for every id in
// src/SlideWorks.Client/src/questions/guest/pin/testIds.ts; add one there and here together.
public sealed class GuestPinInput(IPage page)
{
    public ILocator Input => page.GetByTestId("pin-input");

    // What to do next, which sticks to the top of the card.
    public ILocator Hint => page.GetByTestId("pin-input-hint");

    public ILocator Picture => page.GetByTestId("pin-input-picture");
    public ILocator Pin => page.GetByTestId("pin-input-pin");

    // The picture's description, when the picture can't be loaded.
    public ILocator Alt => page.GetByTestId("pin-input-alt");

    // The empty box of such a picture, which takes no tap.
    public ILocator Blank => page.GetByTestId("pin-input-blank");
}
