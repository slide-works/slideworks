namespace SlideWorks.WebApi.Tests.TranslationEngine;

// Holds every request until its own token is cancelled, then unwinds when ReleaseUnwind is called. Unwound is true once every request has finished.
public sealed class UnwindingHealthHandler : HttpMessageHandler
{
    private readonly TaskCompletionSource _arrived = new(TaskCreationOptions.RunContinuationsAsynchronously);
    private readonly TaskCompletionSource _cancelled = new(TaskCreationOptions.RunContinuationsAsynchronously);
    private readonly TaskCompletionSource _unwind = new(TaskCreationOptions.RunContinuationsAsynchronously);
    private int _inFlight;

    public Task Cancelled => _cancelled.Task;

    public void ReleaseUnwind() => _unwind.TrySetResult();

    public Task Arrived => _arrived.Task;

    public bool Unwound => Arrived.IsCompleted && Volatile.Read(ref _inFlight) == 0;

    // Releases the gate, so a test that failed before ReleaseUnwind cannot leave a request blocked through fixture shutdown.
    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            _unwind.TrySetResult();
        }
        base.Dispose(disposing);
    }

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        Interlocked.Increment(ref _inFlight);
        _arrived.TrySetResult();
        try
        {
            await Task.Delay(Timeout.Infinite, cancellationToken);
        }
        catch (OperationCanceledException)
        {
            _cancelled.TrySetResult();
            await _unwind.Task;
            throw;
        }
        finally
        {
            Interlocked.Decrement(ref _inFlight);
        }
        throw new InvalidOperationException("Unreachable.");
    }
}
