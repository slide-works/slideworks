using Agoda.IoC.Core;
using SlideWorks.WebApi.Features.Results.Contracts;

namespace SlideWorks.WebApi.Features.Results;

// TODO: replace with the reader of the talk's quizzes.
[RegisterPerRequest(For = typeof(IQuizTalkResults))]
public class StubQuizTalkResults : IQuizTalkResults
{
    public Task<IReadOnlyList<ResultItem>> ReadAsync(ResultTalk talk, int first, CancellationToken ct)
        => Task.FromResult<IReadOnlyList<ResultItem>>([]);
}
