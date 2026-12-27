namespace SlideWorks.AcceptanceTests.Pages;

// A guest's place on the leaderboard and at the end (SW-11), inside GuestQuizCard. One member for every id in
// src/SlideWorks.Client/src/quiz/guest/place/testIds.ts; add one there and here together.
public sealed class GuestQuizPlace(IPage page)
{
    public ILocator Root => page.GetByTestId("quiz-place");

    // "Leaderboard" or "Final result"
    public ILocator Kicker => page.GetByTestId("quiz-place-kicker");

    public ILocator Name => page.GetByTestId("quiz-place-name");

    // "4th"
    public ILocator Place => page.GetByTestId("quiz-place-place");

    // "of 38 · 1,500 points"
    public ILocator Points => page.GetByTestId("quiz-place-points");

    // "Up 14 since the last question"
    public ILocator Moved => page.GetByTestId("quiz-place-moved");

    // "2 of 3 right", with the time in accuracy
    public ILocator Right => page.GetByTestId("quiz-place-right");

    // The total time, on an accuracy leaderboard
    public ILocator Time => page.GetByTestId("quiz-place-time");

    // "Nobody scored this time", in place of a place
    public ILocator Nobody => page.GetByTestId("quiz-place-nobody");

    // "You won. Take a bow."
    public ILocator Won => page.GetByTestId("quiz-place-won");

    // "Look up" and the line under it
    public ILocator LookUp => page.GetByTestId("quiz-place-look-up");

    public ILocator Revealing => page.GetByTestId("quiz-place-revealing");

    // While the place hasn't arrived
    public ILocator Waiting => page.GetByTestId("quiz-place-waiting");

    // "Change my name"
    public ILocator Change => page.GetByTestId("quiz-place-change");

    public ILocator Announce => page.GetByTestId("quiz-place-announce");
}
