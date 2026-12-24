using SlideWorks.WebApi.Infrastructure.Rendering.Queue;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.ServerPreviews.Queue.Work;

// The queue the workers and callers see: the fake one, with what they did to it written to a log.
public sealed class RecordingDrawJobs(IDrawJobs inner, Inbox<string> log) : IDrawJobs
{
    private Exception? _claimFailure;

    // The next claim, of either lane, throws this.
    public void FailNextClaim(Exception failure) => Volatile.Write(ref _claimFailure, failure);

    public async Task<long> AddAsync(DrawWork work, TimeSpan deadline, CancellationToken ct)
    {
        var id = await inner.AddAsync(work, deadline, ct);
        log.Add($"add {id}");
        return id;
    }

    public async Task<ClaimedJob?> ClaimAsync(DrawLane lane, bool lastResort, CancellationToken ct)
    {
        if (Interlocked.Exchange(ref _claimFailure, null) is { } failure)
        {
            throw failure;
        }

        var job = await inner.ClaimAsync(lane, lastResort, ct);
        log.Add(job == null ? $"nothing {lane} lastResort={lastResort}" : $"claim {job.Id} lastResort={lastResort}");
        return job;
    }

    public async Task<bool> RenewAsync(long id, Guid leaseId, CancellationToken ct)
    {
        var held = await inner.RenewAsync(id, leaseId, ct);
        log.Add($"renew {id} {held}");
        return held;
    }

    public async Task<bool> FinishAsync(long id, Guid leaseId, string? resultKey, string? resultJson, CancellationToken ct)
    {
        var held = await inner.FinishAsync(id, leaseId, resultKey, resultJson, ct);
        log.Add($"finish {id} {held}");
        return held;
    }

    public async Task<bool> FailAsync(long id, Guid leaseId, DrawErrorKind errorKind, string error, CancellationToken ct)
    {
        var held = await inner.FailAsync(id, leaseId, errorKind, error, ct);
        log.Add($"fail {id} {errorKind} {error}");
        return held;
    }

    public async Task<bool> HandBackAsync(long id, Guid leaseId, bool browserFailed, CancellationToken ct)
    {
        var held = await inner.HandBackAsync(id, leaseId, browserFailed, ct);
        log.Add($"handback {id} browserFailed={browserFailed} {held}");
        return held;
    }

    public async Task CancelAsync(long id)
    {
        await inner.CancelAsync(id);
        log.Add($"cancel {id}");
    }

    public Task<DrawJobState> ReadAsync(long id, CancellationToken ct) => inner.ReadAsync(id, ct);

    public async Task RemoveAsync(long id)
    {
        await inner.RemoveAsync(id);
        log.Add($"remove {id}");
    }

    public Task WaitForChangeAsync(long? jobId, DrawLane? lane, TimeSpan atMost, CancellationToken ct) =>
        inner.WaitForChangeAsync(jobId, lane, atMost, ct);
}
