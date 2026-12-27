namespace SlideWorks.AcceptanceTests.Pages;

// Picking a name and the notices about it on a guest's phone (SW-11), inside GuestQuizCard. One member for every id in
// src/SlideWorks.Client/src/quiz/guest/name/testIds.ts; add one there and here together.
public sealed class GuestQuizName(IPage page)
{
    public ILocator Root => page.GetByTestId("quiz-name");

    // "Quiz"
    public ILocator Kicker => page.GetByTestId("quiz-name-kicker");

    // "Pick a name for the quiz"
    public ILocator Heading => page.GetByTestId("quiz-name-heading");

    public ILocator Box => page.GetByTestId("quiz-name-box");

    // "Everyone in the room can see it. …"
    public ILocator Hint => page.GetByTestId("quiz-name-hint");

    public ILocator Suggest => page.GetByTestId("quiz-name-suggest");

    // "Play as {name}"
    public ILocator Play => page.GetByTestId("quiz-name-play");

    // Beside the box
    public ILocator Refusal => page.GetByTestId("quiz-name-refusal");

    // What a screen reader hears
    public ILocator Announce => page.GetByTestId("quiz-name-announce");

    // "You’re playing as", and the name drawn large
    public ILocator PlayingAs => page.GetByTestId("quiz-name-playing-as");

    public ILocator Named => page.GetByTestId("quiz-name-named");

    // "The first question starts when {presenter} is ready."
    public ILocator StartsWhen => page.GetByTestId("quiz-name-starts-when");

    // "Change my name"
    public ILocator Change => page.GetByTestId("quiz-name-change");

    // Out of the name box, keeping the name
    public ILocator Back => page.GetByTestId("quiz-name-back");

    // A notice that takes the whole card; data-notice is renamed or assigned
    public ILocator Notice => page.GetByTestId("quiz-notice");

    // A notice as one line above the question
    public ILocator NoticeLine => page.GetByTestId("quiz-notice-line");

    public ILocator NoticeText => page.GetByTestId("quiz-notice-text");

    public ILocator NoticeName => page.GetByTestId("quiz-notice-name");

    // "You joined during question {n}, …"
    public ILocator NoticeJoined => page.GetByTestId("quiz-notice-joined");

    public ILocator NoticeChange => page.GetByTestId("quiz-notice-change");

    // What a screen reader hears of a notice
    public ILocator NoticeAnnounce => page.GetByTestId("quiz-notice-announce");
}
