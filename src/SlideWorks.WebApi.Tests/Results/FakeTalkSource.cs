using System.Collections.Concurrent;
using SlideWorks.WebApi.Features.Results;
using SlideWorks.WebApi.Features.Results.Contracts;

namespace SlideWorks.WebApi.Tests.SessionResults;

// Stands in for a source of the composer. A test says what it does for its own talk; every other talk gets no items. It
// records what it was given.
public sealed class FakeTalkSource : IPollTalkResults, IOpenTalkResults
{
    private readonly ConcurrentDictionary<Guid, Func<Task<IReadOnlyList<ResultItem>>>> _answers = new();
    private readonly ConcurrentDictionary<Guid, ResultTalk> _given = new();

    public void Answer(Guid talk, Func<Task<IReadOnlyList<ResultItem>>> answer) => _answers[talk] = answer;

    public void Answer(Guid talk, IReadOnlyList<ResultItem> items) => Answer(talk, () => Task.FromResult(items));

    public void Forget(Guid talk) => _answers.TryRemove(talk, out _);

    public ResultTalk GivenFor(Guid talk) => _given[talk];

    public Task<IReadOnlyList<ResultItem>> ReadAsync(ResultTalk talk, int first, CancellationToken ct)
    {
        _given[talk.SessionId] = talk;
        return _answers.TryGetValue(talk.SessionId, out var answer) ? answer() : Task.FromResult<IReadOnlyList<ResultItem>>([]);
    }
}
