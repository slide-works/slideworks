using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Polls;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Clock;

namespace SlideWorks.WebApi.Features.Polls;

// The deadlines of poll and question rounds (C1). A round is due RoundDeadlines.Grace after its ClosesAt, and is closed
// through IPolls.CloseDueAsync in a scope of its own, so one that fails doesn't stop the others.
[RegisterSingleton(For = typeof(IRoundDeadlineSource), OfCollection = true)]
public sealed class PollDeadlineSource(IServiceScopeFactory scopes, ILogger<PollDeadlineSource> logger) : IRoundDeadlineSource
{
    public async Task<DateTimeOffset?> NextAsync()
    {
        await using var scope = scopes.CreateAsyncScope();
        var earliest = await Timed(scope.ServiceProvider.GetRequiredService<AppDbContext>()).MinAsync(r => r.ClosesAt);
        return earliest + RoundDeadlines.Grace;
    }

    public async Task RunDueAsync(DateTimeOffset now)
    {
        List<Guid> due;
        await using (var scope = scopes.CreateAsyncScope())
        {
            var latest = now - RoundDeadlines.Grace;
            due = await Timed(scope.ServiceProvider.GetRequiredService<AppDbContext>())
                .Where(r => r.ClosesAt <= latest)
                .OrderBy(r => r.ClosesAt)
                .Select(r => r.Id)
                .ToListAsync();
        }
        foreach (var roundId in due)
        {
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                await scope.ServiceProvider.GetRequiredService<IPolls>().CloseDueAsync(roundId);
            }
            catch (Exception ex)
            {
                logger.LogError(ex, "Closing round {RoundId} when its time ran out failed", roundId);
            }
        }
    }

    // The open slide rounds that have a deadline.
    private static IQueryable<Data.PollRound> Timed(AppDbContext db)
        => db.PollRounds.AsNoTracking().Where(r => r.Kind == PollKind.Slide && r.OpenedAt != null && r.ClosedAt == null && r.ClosesAt != null);
}
