namespace SlideWorks.AcceptanceTests.Pages;

// The quiz slide (SW-11 C4, C12): its frame, start screen and question. The leaderboard and winners are in
// QuizSlidePlaces. The ids are src/SlideWorks.Client/src/quiz/slides/testIds.ts's; add one there and here together.
public sealed class QuizSlide(IPage page)
{
    public ILocator Root => page.GetByTestId("layout-quiz");

    // "example.org/join · 482 913", while live.
    public ILocator Join => Root.GetByTestId("quiz-join");

    public ILocator Kicker => Root.GetByTestId("quiz-kicker");

    public ILocator Headline => Root.GetByTestId("quiz-headline");

    // Start: "3 questions", "20 s for each one" and the scoring rule.
    public ILocator QuestionCount => Root.GetByTestId("quiz-question-count");

    public ILocator Limit => Root.GetByTestId("quiz-limit");

    public ILocator Scoring => Root.GetByTestId("quiz-scoring");

    // The names on the start screen, "and 17 more", and the line shown before anyone has one.
    public ILocator Wall => Root.GetByTestId("quiz-wall");

    public ILocator WallNames => Root.GetByTestId("quiz-wall-name");

    public ILocator WallMore => Root.GetByTestId("quiz-wall-more");

    public ILocator WallEmpty => Root.GetByTestId("quiz-wall-empty");

    public ILocator Question => Root.GetByTestId("quiz-question");

    // Absent until the question opens.
    public ILocator Tiles => Root.GetByTestId("quiz-tile");

    // A tile's count and its "Correct" mark, by 0-based position; absent until the answer is shown.
    public ILocator TileCount(int position) => Root.GetByTestId($"quiz-tile-count-{position}");

    public ILocator TileCorrect(int position) => Root.GetByTestId($"quiz-tile-correct-{position}");

    // "3, 2, 1"
    public ILocator GetReady => Root.GetByTestId("quiz-get-ready");

    // "The question starts when Sam Rivera is ready"
    public ILocator Waiting => Root.GetByTestId("quiz-waiting");

    // "Get ready", "Open" or "Closed"
    public ILocator Status => Root.GetByTestId("quiz-status");

    public ILocator Answered => Root.GetByTestId("quiz-answered");

    // "The answer shows when Sam Rivera reveals it"
    public ILocator Locked => Root.GetByTestId("quiz-answer-locked");

    // "31 of 38 got it right"
    public ILocator GotRight => Root.GetByTestId("quiz-got-right");

    // "38 ready", "38 playing" or "38 played".
    public ILocator People => Root.GetByTestId("quiz-people");
}
