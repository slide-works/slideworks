using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;

namespace SlideWorks.WebApi.Features.Results;

// Records that an ended talk's results were first read, never by whom (SW-12 K6). One update that only writes where
// nothing is written yet, so of two readers at once the first time stays, and a running talk keeps none. Per request.
[RegisterPerRequest(For = typeof(ITalkReads))]
public class TalkReads(AppDbContext db, TimeProvider clock) : ITalkReads
{
    public async Task MarkAsync(Guid talk, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        await db.AudienceSessions
            .Where(s => s.Id == talk && s.EndedAt != null && s.ResultsFirstReadAt == null)
            .ExecuteUpdateAsync(s => s.SetProperty(x => x.ResultsFirstReadAt, now), ct);
    }
}
