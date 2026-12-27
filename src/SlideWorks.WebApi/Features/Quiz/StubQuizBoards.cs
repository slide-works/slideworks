using Agoda.IoC.Core;
using SlideWorks.Core.Polls.Quiz;

namespace SlideWorks.WebApi.Features.Quiz;

// TODO: nobody has played until QuizBoards replaces it.
[RegisterSingleton(For = typeof(IQuizBoards))]
public class StubQuizBoards : IQuizBoards
{
    public Task<IReadOnlyList<QuizStanding>> OfAsync(Guid runId) => Task.FromResult<IReadOnlyList<QuizStanding>>([]);
}
