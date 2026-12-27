using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Polls;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Clock;

namespace SlideWorks.WebApi.Features.Polls;

// The deadlines of poll and question rounds (C1). A round is due RoundDeadlines.Grace after its ClosesAt, and is closed
// through IPolls.CloseDueAsync in a scope of its own, so one that fails doesn't stop the others. A close that committed
// is then announced by RoundAnnouncements, after every due round has been closed.
[RegisterSingleton(For = typeof(IRoundDeadlineSource), OfCollection = true)]
public sealed class PollDeadlineSource(IServiceScopeFactory scopes, TimeProvider time, ILogger<PollDeadlineSource> logger) : IRoundDeadlineSource, IDrainedOnStop
{
    private readonly RoundAnnouncements _announcements = new(logger, time);
    private readonly DueRounds _closing = new(
        scopes,
        RoundDeadlines.Grace,
        Timed,
        (services, roundId) => services.GetRequiredService<IPolls>().CloseDueAsync(roundId),
        (ex, roundId) => logger.LogError(ex, "Closing round {RoundId} when its time ran out failed", roundId));

    public Task<DateTimeOffset?> NextAsync() => _closing.NextAsync();

    public Task RunDueAsync(DateTimeOffset now) => _announcements.RunAsync(() => _closing.RunAsync(now), AnnounceAsync);

    public Task DrainAsync() => _announcements.DrainAsync();

    private async Task AnnounceAsync(Guid roundId)
    {
        await using var scope = scopes.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<IPolls>().AnnounceClosedAsync(roundId);
    }

    // The open slide rounds that have a deadline.
    private static IQueryable<DueRound> Timed(AppDbContext db)
        => db.PollRounds.AsNoTracking().Where(r => r.Kind == PollKind.Slide && r.OpenedAt != null && r.ClosedAt == null && r.ClosesAt != null)
            .Select(r => new DueRound { Id = r.Id, At = r.ClosesAt });
}
