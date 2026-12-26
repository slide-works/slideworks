using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Clock;
using SlideWorks.WebApi.Features.OpenResponses.Data;

namespace SlideWorks.WebApi.Features.OpenResponses;

// The deadlines of word-cloud and open-text rounds. A round is due RoundDeadlines.Grace after its ClosesAt, and is closed
// through OpenResponseControls.CloseDueAsync in a scope of its own, so one that fails doesn't stop the others. The closed
// rounds are then announced by RoundAnnouncements, after every due round has been closed.
[RegisterSingleton(For = typeof(IRoundDeadlineSource), OfCollection = true)]
public sealed class OpenResponseDeadlineSource(IServiceScopeFactory scopes, TimeProvider time, ILogger<OpenResponseDeadlineSource> logger) : IRoundDeadlineSource, IDrainedOnStop
{
    private readonly RoundAnnouncements _announcements = new(logger, time);

    // The latest ClosesAt that was due at the last RunDueAsync.
    private DateTimeOffset _ranUpTo = DateTimeOffset.MinValue;

    // Leaves out what was already due at the last run: a round that failed to close waits for the next turn, and must not
    // hide the deadlines still to come. A round that came due since that run is still named.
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
                if (await scope.ServiceProvider.GetRequiredService<OpenResponseControls>().CloseDueAsync(roundId))
                {
                    closed.Add(roundId);
                }
            }
            catch (Exception ex)
            {
                logger.LogError(ex, "Closing open-response round {RoundId} when its time ran out failed", roundId);
            }
        }
        return closed;
    }

    private async Task AnnounceAsync(Guid roundId)
    {
        await using var scope = scopes.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<OpenResponseControls>().AnnounceClosedAsync(roundId);
    }

    // The open rounds that have a deadline.
    private static IQueryable<OpenRound> Timed(AppDbContext db)
        => db.OpenRounds.AsNoTracking().Where(r => r.OpenedAt != null && r.ClosedAt == null && r.ClosesAt != null);
}
