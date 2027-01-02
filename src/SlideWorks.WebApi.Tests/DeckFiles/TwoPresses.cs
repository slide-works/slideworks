using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.DeckFiles;

// Holds the first caller until the second arrives, so that both go on at the same moment.
public sealed class TwoPresses
{
    private readonly TaskCompletionSource _both = new(TaskCreationOptions.RunContinuationsAsynchronously);
    private int _arrived;

    public async Task ArriveAsync()
    {
        if (Interlocked.Increment(ref _arrived) == 2)
        {
            _both.SetResult();
        }
        if (await Task.WhenAny(_both.Task, Task.Delay(Gate.DefaultLimit)) != _both.Task)
        {
            throw new TimeoutException("The second press never arrived.");
        }
    }
}
