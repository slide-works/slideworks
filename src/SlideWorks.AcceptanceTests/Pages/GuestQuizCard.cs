namespace SlideWorks.AcceptanceTests.Pages;

// The frame of a quiz's card on a guest's phone (SW-11), inside GuestPage.Activity while a quiz is on screen. One member
// for every id in src/SlideWorks.Client/src/quiz/guest/testIds.ts; add one there and here together. Each part has its own
// page object: GuestQuizName, GuestQuizQuestion and GuestQuizPlace.
public sealed class GuestQuizCard(IPage page)
{
    public ILocator Scroll => page.GetByTestId("quiz-card-scroll");

    public ILocator Root => page.GetByTestId("quiz-card");

    public ILocator Loading => page.GetByTestId("quiz-card-loading");

    // Why the card can't read this guest's part.
    public ILocator Refused => page.GetByTestId("quiz-card-refused");
}
