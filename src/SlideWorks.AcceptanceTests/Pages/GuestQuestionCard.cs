namespace SlideWorks.AcceptanceTests.Pages;

// A question's card on a guest's phone (SW-10), inside GuestPage.Activity while a question is on screen. One member for
// every id in src/SlideWorks.Client/src/questions/guest/testIds.ts; add one there and here together. Each type's input
// has its own page object.
public sealed class GuestQuestionCard(IPage page)
{
    public ILocator Scroll => page.GetByTestId("question-card-scroll");

    public ILocator Root => page.GetByTestId("question-card");

    public ILocator Kind => page.GetByTestId("question-card-kind");

    // "Round 2", shown from round 2 on
    public ILocator Round => page.GetByTestId("question-card-round");

    public ILocator Question => page.GetByTestId("question-card-question");

    // "Private: <presenter> sees totals only"
    public ILocator Privacy => page.GetByTestId("question-card-privacy");

    // The foot under the input and each of its lines.
    public ILocator Foot => page.GetByTestId("question-foot");

    public ILocator Progress => page.GetByTestId("question-foot-progress");

    public ILocator Send => page.GetByTestId("question-foot-send");

    public ILocator Sending => page.GetByTestId("question-foot-sending");

    public ILocator Queued => page.GetByTestId("question-foot-queued");

    public ILocator Conflict => page.GetByTestId("question-foot-conflict");

    public ILocator SendIt => page.GetByTestId("question-foot-send-it");

    public ILocator Clear => page.GetByTestId("question-foot-clear");

    // A failed send's reason.
    public ILocator Failed => page.GetByTestId("question-foot-failed");

    public ILocator SendAgain => page.GetByTestId("question-foot-send-again");

    public ILocator Sent => page.GetByTestId("question-foot-sent");

    // "38 answers so far"
    public ILocator Answered => page.GetByTestId("question-foot-answered");

    public ILocator ResultsLater => page.GetByTestId("question-foot-results-later");

    public ILocator Change => page.GetByTestId("question-foot-change");

    public ILocator Closed => page.GetByTestId("question-foot-closed");

    // Why nothing was sent, on a closed question.
    public ILocator NotSent => page.GetByTestId("question-foot-not-sent");

    public ILocator NoAnswer => page.GetByTestId("question-foot-no-answer");

    public ILocator JoinedLate => page.GetByTestId("question-foot-joined-late");

    public ILocator NotOpen => page.GetByTestId("question-foot-not-open");

    // Why the card can't read this guest's answer.
    public ILocator Refused => page.GetByTestId("question-foot-refused");

    // What a screen reader hears when the card's state changes.
    public ILocator Announce => page.GetByTestId("question-foot-announce");
}
