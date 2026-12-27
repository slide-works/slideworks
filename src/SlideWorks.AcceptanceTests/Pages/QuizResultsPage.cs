namespace SlideWorks.AcceptanceTests.Pages;

// Who picked what at /decks/{id}/quiz-results, inside the signed-in shell, and the deck page's link to it (SW-11 C14).
public sealed class QuizResultsPage(IPage page)
{
    public static string PathFor(string deckId) => $"/decks/{deckId}/quiz-results";

    public ILocator Link => page.GetByTestId("quiz-results-link");

    public ILocator Page => page.GetByTestId("quiz-results-page");

    public ILocator Loading => page.GetByTestId("quiz-results-loading");

    public ILocator Failed => page.GetByTestId("quiz-results-failed");

    public ILocator Empty => page.GetByTestId("quiz-results-empty");

    public ILocator Back => page.GetByTestId("quiz-results-back");

    public ILocator Title => page.GetByTestId("quiz-results-title");

    public ILocator Subline => page.GetByTestId("quiz-results-subline");

    public ILocator Talk => page.GetByTestId("quiz-results-talk");

    public ILocator Download => page.GetByTestId("quiz-results-download");

    public ILocator Nobody => page.GetByTestId("quiz-results-nobody");

    public ILocator Table => page.GetByTestId("quiz-results-table");

    public ILocator Questions => page.GetByTestId("quiz-results-question");

    public ILocator People => page.GetByTestId("quiz-results-person");

    public ILocator Previous => page.GetByTestId("quiz-results-previous");

    public ILocator Next => page.GetByTestId("quiz-results-next");

    public ILocator Range => page.GetByTestId("quiz-results-range");

    // Cells of one person's row.
    public static ILocator Name(ILocator person) => person.GetByTestId("quiz-results-name");

    public static ILocator Answers(ILocator person) => person.GetByTestId("quiz-results-answer");

    public static ILocator Points(ILocator person) => person.GetByTestId("quiz-results-points");

    public static ILocator Time(ILocator person) => person.GetByTestId("quiz-results-time");
}
