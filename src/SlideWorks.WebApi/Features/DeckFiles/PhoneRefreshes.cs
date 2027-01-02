using Agoda.IoC.Core;
using SlideWorks.WebApi.Realtime;

namespace SlideWorks.WebApi.Features.DeckFiles;

// Tells a deck's phones what its files are now, after a committed write. The write can't be taken back and nothing else
// may publish the deck's state for a long time, so a refresh that fails is made again after each of Retries, outside the
// request, and given up with an error after the last. A try composes the state as it is then, so it never brings back what
// was removed meanwhile. A deck has one run of retries at most: a newer failure gives it its full number again. The
// retries are kept in memory, in this one instance.
[RegisterSingleton(Concrete = true)]
[RegisterSingleton(For = typeof(IHostedService), Factory = typeof(HostedSeam))]
public sealed class PhoneRefreshes(IAudienceRelay audience, TimeProvider clock, ILogger<PhoneRefreshes> logger)
    : IHostedService, IDisposable
{
    public static readonly IReadOnlyList<TimeSpan> Retries =
        [TimeSpan.FromSeconds(1), TimeSpan.FromSeconds(2), TimeSpan.FromSeconds(4), TimeSpan.FromSeconds(8)];

    private readonly Lock _gate = new();

    // The decks whose refresh failed and is being tried again.
    private readonly Dictionary<string, Retry> _retries = new(StringComparer.Ordinal);
    private readonly HashSet<Task> _running = [];
    private readonly CancellationTokenSource _stopping = new();
    private int _disposed;

    // Never throws.
    public async Task RefreshAsync(string deckId)
    {
        if (!await TryAsync(deckId))
        {
            TryAgain(deckId);
        }
    }

    public Task StartAsync(CancellationToken cancellationToken) => Task.CompletedTask;

    // Gives up the retries that are waiting, and waits for the tries in hand, no longer than the host allows.
    public async Task StopAsync(CancellationToken cancellationToken)
    {
        if (Volatile.Read(ref _disposed) == 0)
        {
            try
            {
                await _stopping.CancelAsync();
            }
            catch (ObjectDisposedException)
            {
                // Disposed between the check and the cancel: Dispose already cancelled it.
            }
        }
        Task[] running;
        lock (_gate)
        {
            running = [.. _running];
        }
        await Task.WhenAny(Task.WhenAll(running), Task.Delay(Timeout.InfiniteTimeSpan, cancellationToken));
    }

    // Cancels before releasing the source, so a Dispose that runs before StopAsync still ends the retries. Safe to call twice.
    public void Dispose()
    {
        if (Interlocked.Exchange(ref _disposed, 1) == 0)
        {
            _stopping.Cancel();
            _stopping.Dispose();
        }
    }

    private void TryAgain(string deckId)
    {
        lock (_gate)
        {
            if (_retries.TryGetValue(deckId, out var already))
            {
                already.Failed();
                return;
            }
            var retry = new Retry();
            _retries.Add(deckId, retry);
            // Armed here, so the pause counts from the failure.
            var pause = Pause(Retries[0]);
            _running.RemoveWhere(done => done.IsCompleted);
            _running.Add(RetryAsync(deckId, retry, pause));
        }
    }

    // Ends at once when this has stopped, also after Dispose, when the source no longer gives its token.
    private Task Pause(TimeSpan time)
    {
        try
        {
            return Task.Delay(time, clock, _stopping.Token);
        }
        catch (ObjectDisposedException)
        {
            return Task.CompletedTask;
        }
    }

    private async Task RetryAsync(string deckId, Retry retry, Task pause)
    {
        while (!_stopping.IsCancellationRequested)
        {
            await pause.ConfigureAwait(ConfigureAwaitOptions.SuppressThrowing);
            if (_stopping.IsCancellationRequested)
            {
                return;
            }
            int failures;
            lock (_gate)
            {
                failures = retry.Failures;
                retry.Tries++;
                // The next pause starts before this try, so the tries are no further apart than a slow one is long.
                pause = Pause(Retries[Math.Min(retry.Tries, Retries.Count - 1)]);
            }
            var done = await TryAsync(deckId);
            lock (_gate)
            {
                if (done && retry.Failures == failures)
                {
                    _retries.Remove(deckId);
                    return;
                }
                if (!done && retry.Tries >= Retries.Count)
                {
                    _retries.Remove(deckId);
                    logger.LogError("Gave up telling the phones about the files of deck {DeckId} after {Tries} retries", deckId, retry.Tries);
                    return;
                }
            }
        }
    }

    // One try. False when it failed. Only the exception's type is logged, so the log call stands outside the catch.
    private async Task<bool> TryAsync(string deckId)
    {
        string error;
        try
        {
            await audience.RefreshAsync(deckId);
            return true;
        }
        catch (Exception e)
        {
            error = e.GetType().Name;
        }
        logger.LogWarning("Could not tell the phones about the files of deck {DeckId}: {Error}", deckId, error);
        return false;
    }

    public sealed class HostedSeam : IComponentFactory<IHostedService>
    {
        public IHostedService Build(IComponentResolver c) => c.Resolve<PhoneRefreshes>();
    }

    private sealed class Retry
    {
        public int Tries { get; set; }

        // How many refreshes failed since these retries started, so that a try which ran before the newest failure isn't the last.
        public int Failures { get; private set; }

        public void Failed()
        {
            Failures++;
            Tries = 0;
        }
    }
}
