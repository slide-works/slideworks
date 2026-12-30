using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Polls;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Features.QuickPolls.Contracts;
using SlideWorks.WebApi.Features.QuickPolls.Data;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Realtime.LiveState;

namespace SlideWorks.WebApi.Features.QuickPolls;

// The presenter's view of one quick poll (C3), dismissed or not: what an action answers and what QuickPollControls gives
// for the current one. It reads no tracked row, so a view is never older than its seq. It can't depend on PollReader, which
// depends on QuickPollControls. Per request.
[RegisterPerRequest]
public class QuickPollViews(AppDbContext db, PollRows polls, PollRoundViews views, IAudienceRoster roster, ILiveSeq seq)
{
    // The seq of a view, to be taken before the first read it is made from.
    public Task<long> StampAsync() => seq.NextAsync(LiveScopes.POLL);

    // The asked-on slide's 1-based number now, or null when it has been deleted.
    public async Task<int?> SlideNumberAsync(QuickPoll quick)
        => await db.Slides.AsNoTracking()
            .Where(s => s.Id == quick.AskedOnSlideId && s.DeletedAt == null)
            .Select(s => (int?)s.Position + 1)
            .SingleOrDefaultAsync();

    public async Task<PollControlView> OfAsync(long stamp, QuickPoll quick)
    {
        var pollId = quick.PollId ?? throw new InvalidOperationException($"Quick poll {quick.Id} has no poll.");
        var slide = await SlideNumberAsync(quick) ?? quick.AskedOnNumber;
        var settings = await polls.PollSettingsAsync(pollId);
        var rounds = await db.PollRounds.AsNoTracking()
            .Where(r => r.PollId == pollId && r.Kind == PollKind.Quick)
            .OrderBy(r => r.Number)
            .ToListAsync();
        var joined = await roster.CountAsync(quick.SessionId.ToString());
        var view = await views.OfAsync(stamp, slide, settings, quick.Layout, quick.SlotsJson, rounds, joined);
        return view with
        {
            Quick = new QuickControl(quick.Id.ToString(), quick.Preset, quick.Typed, quick.Small, quick.DismissedAt != null, await SavedAsync(quick)),
        };
    }

    // From the row: a slide only while the saved one exists.
    private async Task<QuickSaved> SavedAsync(QuickPoll quick)
    {
        if (quick.SavedSlideId is { } saved && await db.Slides.AnyAsync(s => s.Id == saved && s.DeletedAt == null))
        {
            return QuickSaved.Slide;
        }
        return quick.SaveRequestedAt != null ? QuickSaved.Waiting : QuickSaved.None;
    }
}
