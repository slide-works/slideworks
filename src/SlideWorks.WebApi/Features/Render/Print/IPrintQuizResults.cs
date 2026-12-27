namespace SlideWorks.WebApi.Features.Render.Print;

// The quiz leaderboards of one session for the print view.
public interface IPrintQuizResults
{
    Task<IReadOnlyList<PrintQuiz>> ReadAsync(string deckId, Guid sessionId, CancellationToken ct);
}
