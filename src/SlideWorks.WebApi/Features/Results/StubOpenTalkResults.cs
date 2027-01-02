using Agoda.IoC.Core;
using SlideWorks.WebApi.Features.Results.Contracts;

namespace SlideWorks.WebApi.Features.Results;

// TODO: replace with the reader of word clouds and typed answers.
[RegisterPerRequest(For = typeof(IOpenTalkResults))]
public class StubOpenTalkResults : IOpenTalkResults
{
    public Task<IReadOnlyList<ResultItem>> ReadAsync(ResultTalk talk, int first, CancellationToken ct)
        => Task.FromResult<IReadOnlyList<ResultItem>>([]);
}
