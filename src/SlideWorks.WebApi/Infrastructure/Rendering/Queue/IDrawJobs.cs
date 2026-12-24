namespace SlideWorks.WebApi.Infrastructure.Rendering.Queue;

// The drawing queue. One row is one drawing. A claim is a hold under a new lease id; every write by the node that draws
// names it and returns false, changing nothing, once the hold is lost (claimed by another, cancelled, failed, removed).
public interface IDrawJobs
{
    // The new row's id; ids are the queue's order. DrawBusyException when DrawLimits.WAITING_MAX rows wait in the Preview
    // lane and this is one more for it.
    Task<long> AddAsync(DrawWork work, TimeSpan deadline, CancellationToken ct);

    // The oldest row of the lane that is waiting, or whose hold ran out with fewer than DrawLimits.ATTEMPTS_MAX attempts.
    // lastResort takes only rows that have waited DrawTimes.LastResort. A row whose hold ran out after the last attempt is
    // marked failed, TimedOut.
    Task<ClaimedJob?> ClaimAsync(DrawLane lane, bool lastResort, CancellationToken ct);

    Task<bool> RenewAsync(long id, Guid leaseId, CancellationToken ct);

    Task<bool> FinishAsync(long id, Guid leaseId, string? resultKey, string? resultJson, CancellationToken ct);

    Task<bool> FailAsync(long id, Guid leaseId, DrawErrorKind errorKind, string error, CancellationToken ct);

    // Back to waiting from now, with the attempt taken off. browserFailed marks the row HandedBack.
    Task<bool> HandBackAsync(long id, Guid leaseId, bool browserFailed, CancellationToken ct);

    // A waiting or drawing row becomes cancelled.
    Task CancelAsync(long id);

    // InvalidOperationException when there is no such row. Marks a row as ClaimAsync does when its last hold ran out.
    Task<DrawJobState> ReadAsync(long id, CancellationToken ct);

    Task RemoveAsync(long id);

    // Returns when the row jobId names, or a row of the lane, changes, or after atMost. A change can be missed, so callers
    // look again.
    Task WaitForChangeAsync(long? jobId, DrawLane? lane, TimeSpan atMost, CancellationToken ct);
}
