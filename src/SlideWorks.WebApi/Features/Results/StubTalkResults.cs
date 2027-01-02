using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Results.Contracts;
using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Features.Results;

// TODO: replace with the composer, which reads the slides, the forms and the four sources.
[RegisterPerRequest(For = typeof(ITalkResults))]
public class StubTalkResults(AppDbContext db) : ITalkResults
{
    private const string NOT_FOUND = "Talk not found";

    public async Task<TalkResults> ReadAsync(string deckId, Guid talk, int first, CancellationToken ct)
    {
        var session = await db.AudienceSessions.AsNoTracking()
            .Where(s => s.Id == talk && s.DeckId == deckId)
            .Select(s => new { s.StartedAt, s.EndedAt, Joined = db.AudienceJoins.Count(j => j.SessionId == s.Id) })
            .SingleOrDefaultAsync(ct) ?? throw new NotFoundException(NOT_FOUND);
        return new TalkResults(talk.ToString(), session.StartedAt, session.EndedAt, session.Joined, []);
    }
}
