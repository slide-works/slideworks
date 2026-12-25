namespace SlideWorks.AcceptanceTests.Pages;

// The input of a guess on a guest's phone (SW-10), inside GuestQuestionCard. One member for every id in
// src/SlideWorks.Client/src/questions/guest/guess/testIds.ts; add one there and here together.
public sealed class GuestGuessInput(IPage page)
{
    public ILocator Input => page.GetByTestId("guess-input");

    public ILocator Field => page.GetByTestId("guess-input-field");

    // The range under the field, which is the error when what is typed can't be sent.
    public ILocator Range => page.GetByTestId("guess-input-range");

    // What a screen reader is told: it holds the number and the sentence once they are shown.
    public ILocator Status => page.GetByTestId("guess-input-status");

    // Once the real number is shown: the number, and the sentence about the guest's own guess.
    public ILocator Answer => page.GetByTestId("guess-input-answer");
    public ILocator Said => page.GetByTestId("guess-input-said");
}
