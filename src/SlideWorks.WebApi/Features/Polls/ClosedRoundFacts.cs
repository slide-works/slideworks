using SlideWorks.Core.Polls.Questions;

namespace SlideWorks.WebApi.Features.Polls;

// What a phone's read takes from a closed round's Final. Results are null for a type that sends phones no number
// (IQuestionType.HasRoom), so a grid's dots are not kept. Guesses never leave the server.
public sealed record ClosedRoundFacts(
    IReadOnlyList<string> Options, IReadOnlyList<int> Counts, int Answered, QuestionResults? Results, IReadOnlyList<int>? Guesses, string? Question = null);
