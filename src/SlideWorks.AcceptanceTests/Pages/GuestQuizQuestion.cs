namespace SlideWorks.AcceptanceTests.Pages;

// A quiz question on a guest's phone (SW-11), inside GuestQuizCard. One member for every id in
// src/SlideWorks.Client/src/quiz/guest/question/testIds.ts; add one there and here together.
public sealed class GuestQuizQuestion(IPage page)
{
    public ILocator Root => page.GetByTestId("quiz-question");

    // "Quiz · Pick one"
    public ILocator Kicker => page.GetByTestId("quiz-question-kicker");

    public ILocator Heading => page.GetByTestId("quiz-question-heading");

    // "{presenter} will start the clock."
    public ILocator WillStart => page.GetByTestId("quiz-question-will-start");

    // 3, 2, 1
    public ILocator Count => page.GetByTestId("quiz-question-count");

    public ILocator GetReady => page.GetByTestId("quiz-question-get-ready");

    // "Change my name", on a waiting question
    public ILocator Change => page.GetByTestId("quiz-question-change");

    public ILocator Answers => page.GetByTestId("quiz-question-answers");

    // An answer by its 0-based position
    public ILocator Answer(int position) => page.GetByTestId($"quiz-question-answer-{position}");

    // The tags on an answer
    public ILocator You => page.GetByTestId("quiz-question-you");

    public ILocator Correct => page.GetByTestId("quiz-question-correct");

    public ILocator Foot => page.GetByTestId("quiz-question-foot");

    // The arrow on the foot's top edge while the last answer is under it
    public ILocator More => page.GetByTestId("quiz-question-more");

    // "Your first tap counts. …"
    public ILocator FirstTap => page.GetByTestId("quiz-question-first-tap");

    public ILocator Sending => page.GetByTestId("quiz-question-sending");

    // "✓ Answer sent" and "after {t} s"
    public ILocator Sent => page.GetByTestId("quiz-question-sent");

    public ILocator After => page.GetByTestId("quiz-question-after");

    public ILocator Offline => page.GetByTestId("quiz-question-offline");

    // "That didn’t send. Tap again.", or why it was refused
    public ILocator Failed => page.GetByTestId("quiz-question-failed");

    // "Question closed. …"
    public ILocator Closed => page.GetByTestId("quiz-question-closed");

    public ILocator Late => page.GetByTestId("quiz-question-late");

    // "You got it. …", "Not this time. …" or "No answer, so no points. …"
    public ILocator Verdict => page.GetByTestId("quiz-question-verdict");

    public ILocator Announce => page.GetByTestId("quiz-question-announce");
}
