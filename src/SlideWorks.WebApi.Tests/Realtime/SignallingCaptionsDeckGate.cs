using System.Collections.Concurrent;
using SlideWorks.WebApi.Realtime.Captions;

namespace SlideWorks.WebApi.Tests.Realtime;

// The real captions gate with a signal on each LockAsync, so a test that holds the gate learns that a hub call is now queued on it,
// without a poll or a delay. The signal is raised after the real LockAsync has run to its first wait, which is where the caller
// is counted as waiting. A test swaps it in with ConfigureTestServices and takes the lock itself on the real CaptionsDeckGate,
// which does not signal.
public sealed class SignallingCaptionsDeckGate(CaptionsDeckGate inner) : ICaptionsDeckGate
{
    private readonly ConcurrentDictionary<string, TaskCompletionSource> _expected = new(StringComparer.Ordinal);

    // Completes when the next caller asks this decorator for the deck's lock.
    public Task NextLockRequestedAsync(string deckId)
        => _expected.GetOrAdd(deckId, _ => new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously)).Task;

    public async Task<IAsyncDisposable> LockAsync(string deckId)
    {
        var locked = inner.LockAsync(deckId);
        if (_expected.TryRemove(deckId, out var expected))
        {
            expected.TrySetResult();
        }
        return await locked;
    }
}
