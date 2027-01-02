namespace SlideWorks.AcceptanceTests.Pages;

// A talk's results at /decks/{id}/results, inside the signed-in shell, and the deck page's link to it (SW-12 K9).
public sealed class ResultsPage(IPage page)
{
    public static string PathFor(string deckId) => $"/decks/{deckId}/results";

    public ILocator Link => page.GetByTestId("results-link");

    public ILocator Page => page.GetByTestId("results-page");

    public ILocator Loading => page.GetByTestId("results-loading");

    public ILocator Failed => page.GetByTestId("results-failed");

    public ILocator Retry => page.GetByTestId("results-retry");

    public ILocator Forbidden => page.GetByTestId("results-forbidden");

    public ILocator Empty => page.GetByTestId("results-empty");

    public ILocator NothingYet => page.GetByTestId("results-nothing-yet");

    public ILocator Back => page.GetByTestId("results-back");

    public ILocator Title => page.GetByTestId("results-title");

    public ILocator Talk => page.GetByTestId("results-talk");

    public ILocator Facts => page.GetByTestId("results-facts");

    public ILocator FactJoined => page.GetByTestId("results-fact-joined");

    public ILocator FactQuestions => page.GetByTestId("results-fact-questions");

    public ILocator FactAnswered => page.GetByTestId("results-fact-answered");

    public ILocator FactMinutes => page.GetByTestId("results-fact-minutes");

    public ILocator LeftOut => page.GetByTestId("results-left-out");

    public ILocator Foot => page.GetByTestId("results-foot");

    public ILocator LiveNote => page.GetByTestId("results-live-note");

    public ILocator Csv => page.GetByTestId("results-csv");

    public ILocator CsvReason => page.GetByTestId("results-csv-reason");

    public ILocator CsvFailed => page.GetByTestId("results-csv-failed");

    public ILocator Compare => page.GetByTestId("results-compare");

    public ILocator CompareLegend => page.GetByTestId("results-compare-legend");

    public ILocator CompareProblem => page.GetByTestId("results-compare-problem");

    public ILocator CompareRetry => page.GetByTestId("results-compare-retry");

    public ILocator Cards => page.GetByTestId("results-card");

    public ILocator CardTitle => page.GetByTestId("results-card-title");

    public ILocator CardSubline => page.GetByTestId("results-card-subline");

    public ILocator CardSlide => page.GetByTestId("results-card-slide");

    public ILocator Rounds => page.GetByTestId("results-rounds");

    public ILocator RoundButtons => page.GetByTestId("results-round");

    public ILocator Deleted => page.GetByTestId("results-deleted");

    public ILocator Edited => page.GetByTestId("results-edited");

    public ILocator CompareNote => page.GetByTestId("results-compare-note");

    public ILocator Hidden => page.GetByTestId("results-hidden");

    public ILocator Nobody => page.GetByTestId("results-nobody");

    public ILocator Bars => page.GetByTestId("results-bar");

    public ILocator BarLabel => page.GetByTestId("results-bar-label");

    public ILocator BarValue => page.GetByTestId("results-bar-value");

    public ILocator BarFill => page.GetByTestId("results-bar-fill");

    public ILocator BarOther => page.GetByTestId("results-bar-other");

    public ILocator BarOtherFill => page.GetByTestId("results-bar-other-fill");

    public ILocator Choices => page.GetByTestId("results-choices");

    public ILocator Scales => page.GetByTestId("results-scales");

    public ILocator Ranking => page.GetByTestId("results-ranking");

    public ILocator Points => page.GetByTestId("results-points");

    public ILocator Words => page.GetByTestId("results-words");

    public ILocator WordItems => page.GetByTestId("results-word");

    public ILocator WordsToggle => page.GetByTestId("results-words-toggle");

    public ILocator Texts => page.GetByTestId("results-texts");

    public ILocator TextItems => page.GetByTestId("results-text");

    public ILocator TextsToggle => page.GetByTestId("results-texts-toggle");

    public ILocator TextsMore => page.GetByTestId("results-texts-more");

    public ILocator TextsFailed => page.GetByTestId("results-texts-failed");

    public ILocator TextsRetry => page.GetByTestId("results-texts-retry");

    public ILocator Questions => page.GetByTestId("results-questions");

    public ILocator QuestionItems => page.GetByTestId("results-question");

    public ILocator QuestionsTop => page.GetByTestId("results-questions-top");

    public ILocator Quiz => page.GetByTestId("results-quiz");

    public ILocator QuizPlaces => page.GetByTestId("results-quiz-place");

    public ILocator QuizQuestions => page.GetByTestId("results-quiz-question");

    public ILocator QuizLink => page.GetByTestId("results-quiz-link");

    public ILocator Guess => page.GetByTestId("results-guess");

    public ILocator GuessBins => page.GetByTestId("results-guess-bin");

    public ILocator GuessMiddle => page.GetByTestId("results-guess-middle");

    public ILocator GuessReal => page.GetByTestId("results-guess-real");

    public ILocator Grid => page.GetByTestId("results-grid");

    public ILocator GridDots => page.GetByTestId("results-grid-dot");

    public ILocator GridItems => page.GetByTestId("results-grid-item");

    public ILocator Pin => page.GetByTestId("results-pin");

    public ILocator PinDots => page.GetByTestId("results-pin-dot");

    public ILocator PinBusiest => page.GetByTestId("results-pin-busiest");
}
