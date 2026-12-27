namespace SlideWorks.AcceptanceTests.Pages;

// The quiz strip on the presenter's phone remote (SW-11 C13). The ids are in
// src/SlideWorks.Client/src/quiz/presenter/testIds.ts and remote/testIds.ts.
public sealed class QuizStrip(IPage page)
{
    public ILocator Root => page.GetByTestId("quiz-strip");

    // The folded line. The strip starts folded, and everything below but Root and Error is inside it.
    public ILocator Fold => Root.GetByTestId("quiz-strip-fold");

    public ILocator State => Root.GetByTestId("quiz-strip-state");

    public ILocator Idle => Root.GetByTestId("quiz-strip-idle");

    public ILocator Error => Root.GetByTestId("quiz-strip-error");

    public ILocator Next => Root.GetByTestId("quiz-strip-next");

    public ILocator Start => Root.GetByTestId("quiz-strip-start");

    public ILocator Close => Root.GetByTestId("quiz-strip-close");

    public ILocator AddTime => Root.GetByTestId("quiz-strip-add-time");

    public ILocator Answer => Root.GetByTestId("quiz-strip-answer");

    public ILocator Replay => Root.GetByTestId("quiz-strip-replay");

    public ILocator Again => Root.GetByTestId("quiz-strip-again");

    public ILocator Ready => Root.GetByTestId("quiz-strip-ready");

    public ILocator Joined => Root.GetByTestId("quiz-strip-joined");

    public ILocator NamesToggle => Root.GetByTestId("quiz-strip-names");

    public ILocator Players => Root.GetByTestId("quiz-strip-player");

    public ILocator Remove => Root.GetByTestId("quiz-strip-remove");

    public ILocator PlayersMore => Root.GetByTestId("quiz-strip-players-more");

    public ILocator Question => Root.GetByTestId("quiz-strip-question");

    // "31 of 39 answered"
    public ILocator Answered => Root.GetByTestId("quiz-strip-answered");

    // Once shown.
    public ILocator Correct => Root.GetByTestId("quiz-strip-correct");

    public ILocator Note => Root.GetByTestId("quiz-strip-note");

    public ILocator Summary => Root.GetByTestId("quiz-strip-summary");

    public ILocator PodiumRows => Root.GetByTestId("quiz-strip-podium-row");

    public ILocator NoThird => Root.GetByTestId("quiz-strip-no-third");
}
