namespace SlideWorks.WebApi.Realtime.LiveState;

// Named locks across pods (C5). One holder per name; not re-entrant. The lease is renewed while the lock is held and lapses
// when the holder's pod dies. Waiting longer than the wait limit throws LiveUnavailableException. Dispose releases.
//
// The lease cannot be fenced: a holder paused past its lease may carry on after another pod took the lock. State read under
// a lock is therefore written back with ILiveStore.CompareAndSetAsync on the version it read.
public interface ILiveLocks
{
    Task<IAsyncDisposable> AcquireAsync(string name, CancellationToken ct = default);
}
