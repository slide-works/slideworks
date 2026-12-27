namespace SlideWorks.AcceptanceTests.Pages;

// The quiz panel's names, leaderboard and winners (SW-11 C13).
public sealed class QuizPanelPlaces(IPage page)
{
    private ILocator Root => page.GetByTestId("quiz-panel");

    // Start: "38 ready of 41 joined".
    public ILocator Ready => Root.GetByTestId("quiz-panel-ready");

    public ILocator Joined => Root.GetByTestId("quiz-panel-joined");

    // "Names (38)", which opens the list on every step but start.
    public ILocator NamesToggle => Root.GetByTestId("quiz-panel-names");

    public ILocator Players => Root.GetByTestId("quiz-panel-player");

    public ILocator Remove => Root.GetByTestId("quiz-panel-remove");

    public ILocator PlayersMore => Root.GetByTestId("quiz-panel-players-more");

    // The sentence about the lead, and each place.
    public ILocator Summary => Root.GetByTestId("quiz-panel-summary");

    public ILocator PodiumRows => Root.GetByTestId("quiz-panel-podium-row");

    // "Only 2 played, so there is no third place."
    public ILocator NoThird => Root.GetByTestId("quiz-panel-no-third");

    // "Who picked what", after the last reveal.
    public ILocator Results => Root.GetByTestId("quiz-panel-results");
}
