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
    private readonly DueRounds _closing = new(
        scopes,
        RoundDeadlines.Grace,
        Timed,
        (services, roundId) => services.GetRequiredService<OpenResponseControls>().CloseDueAsync(roundId),
        (ex, roundId) => logger.LogError(ex, "Closing open-response round {RoundId} when its time ran out failed", roundId));

    public Task<DateTimeOffset?> NextAsync() => _closing.NextAsync();

    public Task RunDueAsync(DateTimeOffset now) => _announcements.RunAsync(() => _closing.RunAsync(now), AnnounceAsync);

    public Task DrainAsync() => _announcements.DrainAsync();

    private async Task AnnounceAsync(Guid roundId)
    {
        await using var scope = scopes.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<OpenResponseControls>().AnnounceClosedAsync(roundId);
    }

    // The open rounds that have a deadline.
    private static IQueryable<DueRound> Timed(AppDbContext db)
        => db.OpenRounds.AsNoTracking().Where(r => r.OpenedAt != null && r.ClosedAt == null && r.ClosesAt != null)
            .Select(r => new DueRound { Id = r.Id, At = r.ClosesAt });
}
