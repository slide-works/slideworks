namespace SlideWorks.WebApi.Infrastructure.Rendering.Queue.Store;

public static class DrawJobsRegistration
{
    public static IServiceCollection AddDrawJobs(this IServiceCollection services) =>
        services.AddSingleton<IDrawJobs, NotBuilt>();

    // TODO: replaced by the Postgres store of the queue.
    private sealed class NotBuilt : IDrawJobs
    {
        private const string NOT_BUILT = "The drawing queue's store is not built yet.";

        public Task<long> AddAsync(DrawWork work, TimeSpan deadline, CancellationToken ct) => throw new NotSupportedException(NOT_BUILT);

        public Task<ClaimedJob?> ClaimAsync(DrawLane lane, bool lastResort, CancellationToken ct) => throw new NotSupportedException(NOT_BUILT);

        public Task<bool> RenewAsync(long id, Guid leaseId, CancellationToken ct) => throw new NotSupportedException(NOT_BUILT);

        public Task<bool> FinishAsync(long id, Guid leaseId, string? resultKey, string? resultJson, CancellationToken ct) => throw new NotSupportedException(NOT_BUILT);

        public Task<bool> FailAsync(long id, Guid leaseId, DrawErrorKind errorKind, string error, CancellationToken ct) => throw new NotSupportedException(NOT_BUILT);

        public Task<bool> HandBackAsync(long id, Guid leaseId, bool browserFailed, CancellationToken ct) => throw new NotSupportedException(NOT_BUILT);

        public Task CancelAsync(long id) => throw new NotSupportedException(NOT_BUILT);

        public Task<DrawJobState> ReadAsync(long id, CancellationToken ct) => throw new NotSupportedException(NOT_BUILT);

        public Task RemoveAsync(long id) => throw new NotSupportedException(NOT_BUILT);

        public Task WaitForChangeAsync(long? jobId, DrawLane? lane, TimeSpan atMost, CancellationToken ct) => throw new NotSupportedException(NOT_BUILT);
    }
}
