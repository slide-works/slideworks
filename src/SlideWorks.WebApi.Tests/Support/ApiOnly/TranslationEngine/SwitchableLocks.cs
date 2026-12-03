using SlideWorks.WebApi.Realtime.LiveState;

namespace SlideWorks.WebApi.Tests.Support.ApiOnly.TranslationEngine;

// The host's locks, with a switch a test flips (SW-1261 C4). Real: the host's own lock. GrantAtOnce: every caller gets the lock
// at once and nothing is held, as when a lease lapsed under a paused holder. Unavailable: acquiring throws
// LiveUnavailableException, as a lock that couldn't be had within its wait limit does. Decorate ILiveLocks with it in
// ConfigureTestServices; a test that flips it sets it back to Real in its teardown.
public sealed class SwitchableLocks(ILiveLocks inner) : ILiveLocks
{
    public enum Mode
    {
        Real,
        GrantAtOnce,
        Unavailable,
    }

    private volatile Mode _mode;

    public Mode Behaviour
    {
        get => _mode;
        set => _mode = value;
    }

    public Task<IAsyncDisposable> AcquireAsync(string name, CancellationToken ct = default)
        => _mode switch
        {
            Mode.GrantAtOnce => Task.FromResult<IAsyncDisposable>(new Nothing()),
            Mode.Unavailable => throw new LiveUnavailableException("The lock was not granted in time.", null),
            _ => inner.AcquireAsync(name, ct),
        };

    private sealed class Nothing : IAsyncDisposable
    {
        public ValueTask DisposeAsync() => ValueTask.CompletedTask;
    }
}
