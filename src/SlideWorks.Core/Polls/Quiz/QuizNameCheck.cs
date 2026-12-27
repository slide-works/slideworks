namespace SlideWorks.Core.Polls.Quiz;

// What QuizNames.Check made of a typed name.
public abstract record QuizNameCheck
{
    private QuizNameCheck()
    {
    }

    // Name is what to store and show; Key is what makes it unique in a session.
    public sealed record Accepted(string Name, string Key) : QuizNameCheck;

    // Code is the error code of the refusal.
    public sealed record Refused(string Code) : QuizNameCheck;
}
