using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Realtime;

namespace SlideWorks.WebApi.Features.QuickPolls;

// The presenter's view of the live session's current quick poll on the slide it was asked on (C3). Per request.
[RegisterPerRequest(For = typeof(IQuickPollControls))]
public class QuickPollControls(AppDbContext db, IAudienceSessions sessions, QuickPollViews views) : IQuickPollControls
{
    public async Task<PollControlView?> ControlAsync(string deckId, int slide)
    {
        // Before the first read, so the view never outranks the event of a change its reads did not see.
        var stamp = await views.StampAsync();
        if (await sessions.ForDeckAsync(deckId) is not { Phase: AudiencePhase.Live, SessionId: { } id })
        {
            return null;
        }
        var session = Guid.Parse(id);
        var quick = await db.QuickPolls.AsNoTracking().SingleOrDefaultAsync(q => q.SessionId == session && q.DismissedAt == null);
        if (quick?.PollId is null || await views.SlideNumberAsync(quick) != slide)
        {
            return null;
        }
        return await views.OfAsync(stamp, quick);
    }
}
