namespace SlideWorks.WebApi.Features.Quiz.Contracts;

// One row of a finished quiz's leaderboard, for the print view and get_poll_results (C14). It can leave the presenter's
// hands, so it holds no answer and nothing that says which option was right.
public sealed record QuizPlace(int Place, string Name, int Points, int TimeMs)
{
    public static QuizPlace From(QuizResultsPerson person) => new(person.Place, person.Name, person.Points, person.TimeMs);
}
