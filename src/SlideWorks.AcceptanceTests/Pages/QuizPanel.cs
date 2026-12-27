namespace SlideWorks.AcceptanceTests.Pages;

// The quiz panel in the presenter window (SW-11 C13): its frame, buttons and question. Names, leaderboard and winners
// are in QuizPanelPlaces. The ids are in src/SlideWorks.Client/src/quiz/presenter/testIds.ts and panel/testIds.ts.
public sealed class QuizPanel(IPage page)
{
    public ILocator Root => page.GetByTestId("quiz-panel");

    public ILocator State => Root.GetByTestId("quiz-panel-state");

    // "Speed · 20 s · 3 questions"
    public ILocator Settings => Root.GetByTestId("quiz-panel-settings");

    public ILocator Idle => Root.GetByTestId("quiz-panel-idle");

    public ILocator Error => Root.GetByTestId("quiz-panel-error");

    public ILocator Keys => Root.GetByTestId("quiz-panel-keys");

    // Each is present only in the phases that allow it.
    public ILocator Next => Root.GetByTestId("quiz-panel-next");

    public ILocator Start => Root.GetByTestId("quiz-panel-start");

    public ILocator Close => Root.GetByTestId("quiz-panel-close");

    public ILocator AddTime => Root.GetByTestId("quiz-panel-add-time");

    public ILocator Answer => Root.GetByTestId("quiz-panel-answer");

    public ILocator Replay => Root.GetByTestId("quiz-panel-replay");

    public ILocator Again => Root.GetByTestId("quiz-panel-again");

    // The question before a replay or playing again, from the panel or the remote.
    public ILocator Confirm => page.GetByTestId("quiz-confirm");

    public ILocator ConfirmYes => page.GetByTestId("quiz-confirm-yes");

    public ILocator ConfirmNo => page.GetByTestId("quiz-confirm-no");

    public ILocator Question => Root.GetByTestId("quiz-panel-question");

    public ILocator Answered => Root.GetByTestId("quiz-panel-answered");

    public ILocator Playing => Root.GetByTestId("quiz-panel-playing");

    // An option's row, count and "(correct)" mark, by 0-based position.
    public ILocator Row(int position) => Root.GetByTestId($"quiz-panel-row-{position}");

    public ILocator Count(int position) => Root.GetByTestId($"quiz-panel-count-{position}");

    public ILocator Correct(int position) => Root.GetByTestId($"quiz-panel-correct-{position}");

    // What the room sees.
    public ILocator Note => Root.GetByTestId("quiz-panel-note");
}
