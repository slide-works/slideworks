namespace SlideWorks.WebApi.Features.Quiz;

// What IQuizPlayers.SetNameAsync came to, when it wasn't refused by an exception. QuizNameResults maps it to the wire.
public abstract record QuizNameResult
{
    public sealed record Accepted(string Name) : QuizNameResult;

    // Nothing was written. Suggestion is a free name made from the one asked for, such as "Ploy 2".
    public sealed record Taken(string Suggestion) : QuizNameResult;
}
