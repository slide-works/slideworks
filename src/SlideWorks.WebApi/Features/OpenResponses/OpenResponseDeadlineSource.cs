using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Clock;
using SlideWorks.WebApi.Features.OpenResponses.Data;

namespace SlideWorks.WebApi.Features.OpenResponses;

// The deadlines of word-cloud and open-text rounds. A round is due RoundDeadlines.Grace after its ClosesAt, and is closed
// through OpenResponseControls.CloseDueAsync in a scope of its own, so one that fails doesn't stop the others. A closed
// round's announcement is tried again at the next turns when it fails.
[RegisterSingleton(For = typeof(IRoundDeadlineSource), OfCollection = true)]
public sealed class OpenResponseDeadlineSource(IServiceScopeFactory scopes, TimeProvider time, ILogger<OpenResponseDeadlineSource> logger) : IRoundDeadlineSource
{
    private readonly RoundAnnouncements _announcements = new(logger);

    // A round already due is left out: one that keeps failing to close would hide every later deadline.
    public async Task<DateTimeOffset?> NextAsync()
    {
        await using var scope = scopes.CreateAsyncScope();
        var latest = time.GetUtcNow() - RoundDeadlines.Grace;
        var earliest = await Timed(scope.ServiceProvider.GetRequiredService<AppDbContext>())
            .Where(r => r.ClosesAt > latest)
            .MinAsync(r => r.ClosesAt);
        return earliest + RoundDeadlines.Grace;
    }

    public async Task RunDueAsync(DateTimeOffset now)
    {
        await _announcements.RetryAsync(AnnounceAsync);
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
            var closed = false;
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                closed = await scope.ServiceProvider.GetRequiredService<OpenResponseControls>().CloseDueAsync(roundId);
            }
            catch (Exception ex)
            {
                logger.LogError(ex, "Closing open-response round {RoundId} when its time ran out failed", roundId);
            }
            if (closed)
            {
                await _announcements.AnnounceAsync(roundId, AnnounceAsync);
            }
        }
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
