using SlideWorks.Core.Polls.Questions;

namespace SlideWorks.WebApi.Features.Polls.Contracts;

// A question's round as IPollTallies.ReadQuestionAsync returns it (SW-10 C3, C5): how many guests have answered, the
// results, and the number per text that phones may be sent. Who may see either is the caller's to apply. Guesses are the
// ones a closed round keeps (C6) and are never sent to anybody.
public sealed record QuestionCounts(
    int Answered, QuestionResults Results, IReadOnlyList<decimal?>? Room, IReadOnlyList<int>? Guesses = null);
