using Agoda.IoC.Core;
using SlideWorks.WebApi.Features.Results.Contracts;

namespace SlideWorks.WebApi.Features.Results;

// TODO: replace with the reader of a round's typed answers, which refuses a round that has none.
[RegisterPerRequest(For = typeof(ITalkAnswers))]
public class StubTalkAnswers : ITalkAnswers
{
    public Task<AnswerPage> PageAsync(string deckId, Guid round, int after, int take, CancellationToken ct)
        => Task.FromResult(new AnswerPage([], 0, null));
}
