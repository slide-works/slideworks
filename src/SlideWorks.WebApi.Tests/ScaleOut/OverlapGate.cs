using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.ScaleOut;

// Makes two pods' operations on one deck really overlap, without a sleep. Each pod arrives once, by entering the deck's lock or
// by reading its state. A read waits (bounded by Gate.DefaultLimit) until both pods have arrived; a lock entry never waits. With
// the lock in place, the second pod arrives at the lock while the first holds it, so the first's read goes through and the
// second proceeds after it: serialised. Without the lock, both read the same version and both write: a lost update. Armed for one
// deck; reads and locks of other keys pass.
public sealed class OverlapGate
{
    private readonly Lock _lock = new();
    private readonly HashSet<string> _arrived = [];
    private readonly TaskCompletionSource _both = new(TaskCreationOptions.RunContinuationsAsynchronously);
    private string? _deckId;

    public void Arm(string deckId)
    {
        lock (_lock)
        {
            _deckId = deckId;
        }
    }

    public bool Watches(string deckId)
    {
        lock (_lock)
        {
            return _deckId == deckId;
        }
    }

    public void Arrive(string pod)
    {
        lock (_lock)
        {
            _arrived.Add(pod);
            if (_arrived.Count == 2)
            {
                _both.TrySetResult();
            }
        }
    }

    public async Task BothArrivedAsync()
    {
        if (await Task.WhenAny(_both.Task, Task.Delay(Gate.DefaultLimit)) != _both.Task)
        {
            throw new TimeoutException($"The second pod did not reach the deck within {Gate.DefaultLimit.TotalSeconds:0.#} s.");
        }
    }
}
