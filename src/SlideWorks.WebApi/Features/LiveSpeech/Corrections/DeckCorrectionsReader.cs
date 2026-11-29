using System.Collections.Concurrent;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Captions;
using SlideWorks.WebApi.Data;

namespace SlideWorks.WebApi.Features.LiveSpeech.Corrections;

// Reads a deck's corrections list for the live caption pipeline. It opens its own scope, so a singleton caller needs no
// request. A list is kept for 30 seconds; Forget (a successful PUT) drops it, and a read that began before a Forget is
// not kept, so it cannot put the old list back.
[RegisterSingleton(For = typeof(IDeckCorrections))]
public sealed class DeckCorrectionsReader(IServiceScopeFactory scopes, TimeProvider clock, ILogger<DeckCorrectionsReader> logger) : IDeckCorrections
{
    public static readonly TimeSpan CACHE_FOR = TimeSpan.FromSeconds(30);

    private readonly ConcurrentDictionary<string, (DateTimeOffset At, IReadOnlyList<DeckCorrection> List)> _cache = new(StringComparer.Ordinal);
    private long _generation;

    public async Task<IReadOnlyList<DeckCorrection>> ForDeckAsync(string deckId, CancellationToken cancellationToken)
    {
        if (_cache.TryGetValue(deckId, out var hit) && clock.GetUtcNow() - hit.At < CACHE_FOR)
        {
            return hit.List;
        }

        var generation = Interlocked.Read(ref _generation);
        try
        {
            await using var scope = scopes.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var rows = await db.DeckCorrections.AsNoTracking().Where(c => c.DeckId == deckId).OrderBy(c => c.Position).ToListAsync(cancellationToken);
            IReadOnlyList<DeckCorrection> list = [.. rows.Select(r => new DeckCorrection(r.Heard, r.Meant))];
            if (Interlocked.Read(ref _generation) == generation)
            {
                _cache[deckId] = (clock.GetUtcNow(), list);
            }
            return list;
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            logger.LogWarning(e, "Reading the corrections of deck {DeckId} failed; using none", deckId);
            return [];
        }
    }

    public void Forget(string deckId)
    {
        Interlocked.Increment(ref _generation);
        _cache.TryRemove(deckId, out _);
    }
}
