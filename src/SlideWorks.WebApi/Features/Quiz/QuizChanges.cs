using Agoda.IoC.Core;
using SlideWorks.WebApi.Features.Polls;

namespace SlideWorks.WebApi.Features.Quiz;

// Marks the slide in the poll's half-second pump, so a quiz's presenter view is published with the answers' own.
[RegisterSingleton(For = typeof(IQuizChanges))]
public sealed class QuizChanges(PollTallyPump pump) : IQuizChanges
{
    public void Changed(string deckId, int slide) => pump.Mark(deckId, slide);
}
