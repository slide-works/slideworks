using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Results.Contracts;

namespace SlideWorks.WebApi.Features.Results;

// TODO: replace with the list of the talks somebody answered in.
[RegisterPerRequest(For = typeof(ITalkList))]
public class StubTalkList(AppDbContext db) : ITalkList
{
    public async Task<TalkList> ReadAsync(string deckId, CancellationToken ct)
        => new(await db.Decks.AsNoTracking().Where(d => d.Id == deckId).Select(d => d.Title).SingleAsync(ct), [], 0);
}
