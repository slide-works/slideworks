using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Features.Decks;

public static class DeckDbExtensions
{
    public static async Task<Deck> RequireDeckAsync(this AppDbContext db, string deckId, bool tracking = true)
    {
        var decks = tracking ? db.Decks : db.Decks.AsNoTracking();
        return await decks.SingleOrDefaultAsync(d => d.Id == deckId)
            ?? throw new NotFoundException(DeckReader.NOT_FOUND);
    }
}
