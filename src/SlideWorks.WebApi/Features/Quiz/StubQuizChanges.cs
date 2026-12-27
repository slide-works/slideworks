using Agoda.IoC.Core;

namespace SlideWorks.WebApi.Features.Quiz;

// TODO: marks nothing until QuizChanges replaces it.
[RegisterSingleton(For = typeof(IQuizChanges))]
public class StubQuizChanges : IQuizChanges
{
    public void Changed(string deckId, int slide)
    {
        // Nothing is published yet.
    }
}
