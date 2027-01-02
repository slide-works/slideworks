using System.Collections.Concurrent;
using SlideWorks.WebApi.Features.Results;

namespace SlideWorks.WebApi.Tests.SessionResults;

// Records each read that was marked.
public sealed class RecordingTalkReads : ITalkReads
{
    private readonly ConcurrentQueue<Guid> _marked = new();

    public int Of(Guid talk) => _marked.Count(id => id == talk);

    public Task MarkAsync(Guid talk, CancellationToken ct)
    {
        _marked.Enqueue(talk);
        return Task.CompletedTask;
    }
}
