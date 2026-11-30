namespace SlideWorks.WebApi.Tests.LiveState;

// The starting gate of a race test. Every racer calls ReadyAsync, which parks it; the test calls ReleaseAsync, which waits
// (bounded) until every racer has really arrived and only then lets them all go. Releasing a plain TaskCompletionSource right
// after Task.Run lets early racers finish before late ones have started, so the calls need not overlap at all.
public sealed class RaceStart(int racers)
{
    private readonly TaskCompletionSource _allReady = new(TaskCreationOptions.RunContinuationsAsynchronously);
    private readonly TaskCompletionSource _go = new(TaskCreationOptions.RunContinuationsAsynchronously);
    private int _ready;

    public Task ReadyAsync()
    {
        if (Interlocked.Increment(ref _ready) == racers)
        {
            _allReady.SetResult();
        }
        return _go.Task;
    }

    public async Task ReleaseAsync()
    {
        await _allReady.Task.BoundedAsync();
        _go.SetResult();
    }
}
