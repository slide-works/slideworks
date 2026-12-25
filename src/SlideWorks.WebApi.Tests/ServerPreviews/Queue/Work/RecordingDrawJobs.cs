using SlideWorks.WebApi.Infrastructure.Rendering.Queue;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.ServerPreviews.Queue.Work;

// The queue the workers and callers see: the fake one, with what they did to it written to a log.
public sealed class RecordingDrawJobs(IDrawJobs inner, Inbox<string> log) : IDrawJobs
{
    private Exception? _claimFailure;
    private volatile bool _cancelled;

    // Thrown by the next FinishAsync, before it does anything or once it has.
    public (Exception Error, bool Committed)? FinishFailure { get; set; }

    // Every read throws while this is set.
    public Exception? ReadFailure { get; set; }

    // The caller's clean-up step that throws: "cancel", "read" (the first one after a cancel) or "remove".
    public string? FailingClearStep { get; set; }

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
        var failure = FinishFailure;
        FinishFailure = null;
        if (failure is { Committed: false })
        {
            throw failure.Value.Error;
        }

        var held = await inner.FinishAsync(id, leaseId, resultKey, resultJson, ct);
        log.Add($"finish {id} {held}");
        if (failure != null)
        {
            throw failure.Value.Error;
        }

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
        FailClearStep("cancel");
        _cancelled = true;
        await inner.CancelAsync(id);
        log.Add($"cancel {id}");
    }

    public Task<DrawJobState> ReadAsync(long id, CancellationToken ct)
    {
        if (ReadFailure != null)
        {
            throw ReadFailure;
        }

        if (_cancelled)
        {
            FailClearStep("read");
        }

        return inner.ReadAsync(id, ct);
    }

    public async Task RemoveAsync(long id)
    {
        FailClearStep("remove");
        await inner.RemoveAsync(id);
        log.Add($"remove {id}");
    }

    public Task WaitForChangeAsync(long? jobId, DrawLane? lane, TimeSpan atMost, CancellationToken ct) =>
        inner.WaitForChangeAsync(jobId, lane, atMost, ct);

    private void FailClearStep(string step)
    {
        if (FailingClearStep == step)
        {
            throw new IOException($"{step} failed: Password=secret");
        }
    }
}
