namespace SlideWorks.AcceptanceTests.Pages;

// The quiz slide's leaderboard and winners (SW-11 C12).
public sealed class QuizSlidePlaces(IPage page)
{
    private ILocator Root => page.GetByTestId("layout-quiz");

    // The top three. The places, names and points below list the biggest climb's after theirs.
    public ILocator BoardRows => Root.GetByTestId("quiz-board-row");

    public ILocator BoardPlaces => Root.GetByTestId("quiz-board-place");

    public ILocator BoardNames => Root.GetByTestId("quiz-board-name");

    public ILocator BoardPoints => Root.GetByTestId("quiz-board-points");

    // The biggest climb, and how many places it was.
    public ILocator Climber => Root.GetByTestId("quiz-board-climber");

    public ILocator ClimberMoved => Root.GetByTestId("quiz-board-climber-moved");

    public ILocator OwnPlace => Root.GetByTestId("quiz-own-place");

    // The three blocks, and the name and points on those revealed.
    public ILocator PodiumBlocks => Root.GetByTestId("quiz-podium-block");

    public ILocator PodiumNames => Root.GetByTestId("quiz-podium-name");

    public ILocator PodiumPoints => Root.GetByTestId("quiz-podium-points");

    // "and 2 more"
    public ILocator PodiumMore => Root.GetByTestId("quiz-podium-more");

    public ILocator NobodyScored => Root.GetByTestId("quiz-nobody-scored");
}
