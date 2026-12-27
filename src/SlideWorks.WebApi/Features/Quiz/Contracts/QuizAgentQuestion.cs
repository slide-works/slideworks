namespace SlideWorks.WebApi.Features.Quiz.Contracts;

// One question's totals as it was asked. Number is its number in the quiz, and Counts has one number for each option. The
// correct option is not here.
public sealed record QuizAgentQuestion(int Number, string Question, IReadOnlyList<string> Options, int Answered, IReadOnlyList<int> Counts)
{
    public static QuizAgentQuestion From(QuizResultsQuestion asked)
        => new(asked.Number, asked.Question, asked.Options, asked.Counts.Sum(), asked.Counts);
}
