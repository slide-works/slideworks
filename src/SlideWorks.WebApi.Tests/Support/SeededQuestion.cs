using SlideWorks.WebApi.Features.Polls.Data;

namespace SlideWorks.WebApi.Tests.Support;

// What QuestionSeed made: the live deck with its question slide, and the open round on it.
public sealed record SeededQuestion(SeededPoll Slide, PollRound Round)
{
    public string RoundId => Round.Id.ToString();
}
