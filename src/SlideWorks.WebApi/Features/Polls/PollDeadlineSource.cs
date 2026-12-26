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

    // The latest ClosesAt that was due at the last RunDueAsync.
    private DateTimeOffset _ranUpTo = DateTimeOffset.MinValue;

    // Leaves out what was already due at the last run: a round that failed to close waits for the next turn, and must not
    // hide the deadlines still to come.
    public async Task<DateTimeOffset?> NextAsync()
    {
        await using var scope = scopes.CreateAsyncScope();
        var ranUpTo = _ranUpTo;
        var earliest = await Timed(scope.ServiceProvider.GetRequiredService<AppDbContext>())
            .Where(r => r.ClosesAt > ranUpTo)
            .MinAsync(r => r.ClosesAt);
        return earliest + RoundDeadlines.Grace;
    }

    public Task RunDueAsync(DateTimeOffset now) => _announcements.RunAsync(() => CloseDueAsync(now), AnnounceAsync);

    public Task DrainAsync() => _announcements.DrainAsync();

    private async Task<IReadOnlyCollection<Guid>> CloseDueAsync(DateTimeOffset now)
    {
        var latest = now - RoundDeadlines.Grace;
        _ranUpTo = latest;
        List<Guid> due;
        await using (var scope = scopes.CreateAsyncScope())
        {
            due = await Timed(scope.ServiceProvider.GetRequiredService<AppDbContext>())
                .Where(r => r.ClosesAt <= latest)
                .OrderBy(r => r.ClosesAt)
                .Select(r => r.Id)
                .ToListAsync();
        }
        var closed = new List<Guid>();
        foreach (var roundId in due)
        {
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                if (await scope.ServiceProvider.GetRequiredService<IPolls>().CloseDueAsync(roundId))
                {
                    closed.Add(roundId);
                }
            }
            catch (Exception ex)
            {
                logger.LogError(ex, "Closing round {RoundId} when its time ran out failed", roundId);
            }
        }
        return closed;
    }

    private async Task AnnounceAsync(Guid roundId)
    {
        await using var scope = scopes.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<IPolls>().AnnounceClosedAsync(roundId);
    }

    // The open slide rounds that have a deadline.
    private static IQueryable<Data.PollRound> Timed(AppDbContext db)
        => db.PollRounds.AsNoTracking().Where(r => r.Kind == PollKind.Slide && r.OpenedAt != null && r.ClosedAt == null && r.ClosesAt != null);
}
