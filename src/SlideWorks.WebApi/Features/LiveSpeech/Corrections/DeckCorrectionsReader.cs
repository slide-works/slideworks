using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Captions;
using SlideWorks.WebApi.Data;

namespace SlideWorks.WebApi.Features.LiveSpeech.Corrections;

// Reads a deck's corrections list for the live caption pipeline. It opens its own scope, so a singleton caller needs no
// request. A list is kept for 30 seconds in DeckCorrectionsCache, which a successful PUT clears.
[RegisterSingleton(For = typeof(IDeckCorrections))]
public sealed class DeckCorrectionsReader(IServiceScopeFactory scopes, DeckCorrectionsCache cache, ILogger<DeckCorrectionsReader> logger) : IDeckCorrections
{
    public async Task<IReadOnlyList<DeckCorrection>> ForDeckAsync(string deckId, CancellationToken cancellationToken)
    {
        if (cache.TryGet(deckId, out var hit))
        {
            return hit;
        }

        var generation = cache.Generation;
        try
        {
            await using var scope = scopes.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var rows = await db.DeckCorrections.AsNoTracking().Where(c => c.DeckId == deckId).OrderBy(c => c.Position).ToListAsync(cancellationToken);
            IReadOnlyList<DeckCorrection> list = [.. rows.Select(r => new DeckCorrection(r.Heard, r.Meant))];
            cache.Put(deckId, list, generation);
            return list;
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            logger.LogWarning(e, "Reading the corrections of deck {DeckId} failed; using none", deckId);
            return [];
        }
    }
}
