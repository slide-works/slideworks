using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Polls;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Clock;

namespace SlideWorks.WebApi.Features.Quiz;

// The deadlines of quiz rounds (C7): a scheduled round opens at its OpensAt, with no grace, and an open one closes
// RoundDeadlines.Grace after its ClosesAt. Each is done by IQuizRounds in a scope of its own, and what changed is then
// announced by RoundAnnouncements: the closes first, then the openings.
[RegisterSingleton(For = typeof(IRoundDeadlineSource), OfCollection = true)]
public sealed class QuizDeadlineSource(IServiceScopeFactory scopes, TimeProvider time, ILogger<QuizDeadlineSource> logger) : IRoundDeadlineSource, IDrainedOnStop
{
    private readonly RoundAnnouncements _announcements = new(logger, time);
    private readonly DueRounds _opening = new(
        scopes,
        TimeSpan.Zero,
        Scheduled,
        (services, roundId) => services.GetRequiredService<IQuizRounds>().OpenDueAsync(roundId),
        (ex, roundId) => logger.LogError(ex, "Opening quiz round {RoundId} when its time came failed", roundId));

    private readonly DueRounds _closing = new(
        scopes,
        RoundDeadlines.Grace,
        Timed,
        (services, roundId) => services.GetRequiredService<IQuizRounds>().CloseDueAsync(roundId),
        (ex, roundId) => logger.LogError(ex, "Closing quiz round {RoundId} when its time ran out failed", roundId));

    public async Task<DateTimeOffset?> NextAsync()
    {
        var opens = await _opening.NextAsync();
        var closes = await _closing.NextAsync();
        return opens < closes || closes is null ? opens : closes;
    }

    // Each half is a turn of its own: what one committed is announced even when the other then fails, which it would
    // otherwise take with it, and no later turn would find it.
    public async Task RunDueAsync(DateTimeOffset now)
    {
        await _announcements.RunAsync(() => _closing.RunAsync(now), AnnounceAsync);
        await _announcements.RunAsync(() => _opening.RunAsync(now), AnnounceAsync);
    }

    public Task DrainAsync() => _announcements.DrainAsync();

    private async Task AnnounceAsync(Guid roundId)
    {
        await using var scope = scopes.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<IQuizRounds>().AnnounceAsync(roundId);
    }

    // The scheduled rounds: waiting to open.
    private static IQueryable<DueRound> Scheduled(AppDbContext db)
        => db.PollRounds.AsNoTracking()
            .Where(r => r.Kind == PollKind.Quiz && r.OpenedAt == null && r.ClosedAt == null && r.OpensAt != null)
            .Select(r => new DueRound { Id = r.Id, At = r.OpensAt });

    // The open rounds that have a deadline.
    private static IQueryable<DueRound> Timed(AppDbContext db)
        => db.PollRounds.AsNoTracking()
            .Where(r => r.Kind == PollKind.Quiz && r.OpenedAt != null && r.ClosedAt == null && r.ClosesAt != null)
            .Select(r => new DueRound { Id = r.Id, At = r.ClosesAt });
}
