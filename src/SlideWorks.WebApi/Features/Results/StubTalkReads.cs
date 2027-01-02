using Agoda.IoC.Core;

namespace SlideWorks.WebApi.Features.Results;

// TODO: replace with the one update that stamps an ended talk's first read.
[RegisterPerRequest(For = typeof(ITalkReads))]
public class StubTalkReads : ITalkReads
{
    public Task MarkAsync(Guid talk, CancellationToken ct) => Task.CompletedTask;
}
