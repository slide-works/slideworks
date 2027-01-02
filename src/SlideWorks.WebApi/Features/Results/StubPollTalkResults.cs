using Agoda.IoC.Core;
using SlideWorks.WebApi.Features.Results.Contracts;

namespace SlideWorks.WebApi.Features.Results;

// TODO: replace with the reader of slide and quick poll rounds.
[RegisterPerRequest(For = typeof(IPollTalkResults))]
public class StubPollTalkResults : IPollTalkResults
{
    public Task<IReadOnlyList<ResultItem>> ReadAsync(ResultTalk talk, int first, CancellationToken ct)
        => Task.FromResult<IReadOnlyList<ResultItem>>([]);
}
