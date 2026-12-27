using Agoda.IoC.Core;

namespace SlideWorks.WebApi.Features.Quiz;

// TODO: lands nowhere until QuizResume replaces it.
[RegisterPerRequest(For = typeof(IQuizResume))]
public class StubQuizResume : IQuizResume
{
    public Task<int?> StepAsync(string deckId, int slide) => Task.FromResult<int?>(null);
}
