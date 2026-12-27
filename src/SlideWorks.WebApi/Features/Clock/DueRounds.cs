using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;

namespace SlideWorks.WebApi.Features.Clock;

// What a deadline source does for one kind of due round: it names the next moment, and does everything whose moment has come.
// waiting is the rounds still waiting; a round is due grace after its At. act does one round in a scope of its own and says
// whether it changed, so one that fails (failed is told) doesn't stop the others. A source owns one for each kind of
// deadline it has, and announces what RunAsync returns through RoundAnnouncements.
public sealed class DueRounds(
    IServiceScopeFactory scopes,
    TimeSpan grace,
    Func<AppDbContext, IQueryable<DueRound>> waiting,
    Func<IServiceProvider, Guid, Task<bool>> act,
    Action<Exception, Guid> failed)
{
    // The latest At that was due at the last RunAsync.
    private DateTimeOffset _ranUpTo = DateTimeOffset.MinValue;

    // Leaves out what was already due at the last run: a round that failed waits for the next turn, and must not hide the
    // deadlines still to come. A round that came due since that run is still named.
    public async Task<DateTimeOffset?> NextAsync()
    {
        await using var scope = scopes.CreateAsyncScope();
        var ranUpTo = _ranUpTo;
        var earliest = await waiting(scope.ServiceProvider.GetRequiredService<AppDbContext>())
            .Where(r => r.At > ranUpTo)
            .MinAsync(r => r.At);
        return earliest + grace;
    }

    // Does every round that is due at now, earliest first, and returns the ids of those that changed.
    public async Task<IReadOnlyCollection<Guid>> RunAsync(DateTimeOffset now)
    {
        var latest = now - grace;
        _ranUpTo = latest;
        List<Guid> due;
        await using (var scope = scopes.CreateAsyncScope())
        {
            due = await waiting(scope.ServiceProvider.GetRequiredService<AppDbContext>())
                .Where(r => r.At <= latest)
                .OrderBy(r => r.At)
                .Select(r => r.Id)
                .ToListAsync();
        }
        var changed = new List<Guid>();
        foreach (var roundId in due)
        {
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                if (await act(scope.ServiceProvider, roundId))
                {
                    changed.Add(roundId);
                }
            }
            catch (Exception ex)
            {
                failed(ex, roundId);
            }
        }
        return changed;
    }
}
