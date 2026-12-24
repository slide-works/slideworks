namespace SlideWorks.AcceptanceTests.Pages;

// The scales' input on a guest's question card (SW-10), inside GuestQuestionCard.Root. One member for every id in
// src/SlideWorks.Client/src/questions/guest/scales/testIds.ts; add one there and here together. Statements count from 0
// in written order; a score is the number on its button.
public sealed class GuestScalesInput(IPage page)
{
    public ILocator Root => page.GetByTestId("scales-input");

    // What the lowest and highest scores mean.
    public ILocator Ends => page.GetByTestId("scales-ends");

    public ILocator Statement(int statement) => page.GetByTestId($"scales-statement-{statement}");

    public ILocator Score(int statement, int score) => page.GetByTestId($"scales-score-{statement}-{score}");

    // "Room 3.8" beside a statement.
    public ILocator Room(int statement) => page.GetByTestId($"scales-room-{statement}");
}
