using SlideWorks.WebApi.Features.Clock;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Clock;

// One more deadline source on a host, registered after the app's own, so each turn of RoundDeadlines reaches it once the
// app's sources have run. A test waits for the turn that saw the time it moved the clock to.
public sealed class TurnProbe : IRoundDeadlineSource
{
    private readonly Lock _gate = new();
    private readonly List<(DateTimeOffset AtLeast, TaskCompletionSource Seen)> _waiters = [];
    private DateTimeOffset _latest = DateTimeOffset.MinValue;

    public int Turns { get; private set; }

    public Task<DateTimeOffset?> NextAsync() => Task.FromResult<DateTimeOffset?>(null);

    public Task RunDueAsync(DateTimeOffset now)
    {
        lock (_gate)
        {
            Turns++;
            _latest = now > _latest ? now : _latest;
            _waiters.RemoveAll(w => w.AtLeast <= _latest && w.Seen.TrySetResult());
        }
        return Task.CompletedTask;
    }

    public async Task TurnAsync(DateTimeOffset atLeast)
    {
        var seen = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        lock (_gate)
        {
            if (_latest >= atLeast)
            {
                return;
            }
            _waiters.Add((atLeast, seen));
        }
        await Bounded.AwaitAsync(seen.Task, "A turn that saw the new time", Gate.DefaultLimit);
    }
}
