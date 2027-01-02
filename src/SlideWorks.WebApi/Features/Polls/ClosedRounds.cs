using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using SlideWorks.Core.Polls.Questions;
using SlideWorks.WebApi.Data;

namespace SlideWorks.WebApi.Features.Polls;

// The closed rounds that phones are reading. When a round closes every phone on the slide reads it at once, so its Final is
// loaded and parsed once on each instance, not once for each phone.
//
// Nothing here has to be cleared, on any instance: a Final is written together with ClosedAt, and what is cached here never
// changes after that. Only its Real is written later, when a guess's answer is shown, so don't add Real to the cached
// facts. Reopening clears both, and the next close has a ClosedAt of its own, which is part of the key. A singleton: a load
// opens a scope of its own, because the reads that wait for it share it.
[RegisterSingleton]
public sealed class ClosedRounds(IServiceScopeFactory scopes) : IDisposable
{
    private static readonly TimeSpan _keptAfterTheLastRead = TimeSpan.FromMinutes(10);

    private readonly MemoryCache _cache = new(new MemoryCacheOptions());

    private readonly Lock _gate = new();

    // What the round closed with at closedAt, or null when it has been reopened since.
    public async Task<ClosedRoundFacts?> ReadAsync(Guid roundId, DateTimeOffset closedAt)
    {
        var key = (roundId, closedAt);
        Lazy<Task<ClosedRoundFacts?>> load;
        // So that reads arriving together start one load between them.
        lock (_gate)
        {
            if (!_cache.TryGetValue(key, out Lazy<Task<ClosedRoundFacts?>>? started))
            {
                started = new(() => LoadAsync(roundId, closedAt));
                _cache.Set(key, started, new MemoryCacheEntryOptions { SlidingExpiration = _keptAfterTheLastRead });
            }
            load = started!;
        }

        var keep = false;
        try
        {
            var facts = await load.Value;
            keep = facts is not null;
            return facts;
        }
        finally
        {
            // A load that failed, or came too late, is not one to hand to the next read.
            if (!keep)
            {
                _cache.Remove(key);
            }
        }
    }

    public void Dispose() => _cache.Dispose();

    private async Task<ClosedRoundFacts?> LoadAsync(Guid roundId, DateTimeOffset closedAt)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var round = await db.PollRounds.AsNoTracking()
            .Where(r => r.Id == roundId)
            .Select(r => new { r.ClosedAt, r.Shape, r.Final })
            .SingleAsync();
        if (round.ClosedAt != closedAt)
        {
            return null;
        }
        var final = round.Final ?? throw new InvalidOperationException($"Closed round {roundId} has no final result.");
        // A question's Shape starts with its layout (C1).
        var type = round.Shape is null ? null : QuestionTypes.Find(round.Shape.Split(':')[0]);
        return new ClosedRoundFacts(final.Options, final.Counts, final.Answered, type is { HasRoom: true } ? final.Results : null, final.Guesses, final.Question);
    }
}
