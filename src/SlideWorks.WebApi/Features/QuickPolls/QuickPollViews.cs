using System.Text.Json;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Quick;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.OpenResponses;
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
public class QuickPollViews(AppDbContext db, PollRows polls, PollRoundViews views, IAudienceRoster roster, ILiveSeq seq, IQuickGonePublisher gone, IQuickOpenGonePublisher openGone)
{
    // The seq of a view, to be taken before the first read it is made from.
    public Task<long> StampAsync() => seq.NextAsync(LiveScopes.POLL);

    // The asked-on slide's 1-based number now, or null when it has been deleted.
    public async Task<int?> SlideNumberAsync(QuickPoll quick)
        => await db.Slides.AsNoTracking()
            .Where(s => s.Id == quick.AskedOnSlideId && s.DeletedAt == null)
            .Select(s => (int?)s.Position + 1)
            .SingleOrDefaultAsync();

    // The gone event of a dismissed quick poll (C3). A deleted slide has no number now, so it takes the asked one.
    public async Task PublishGoneAsync(string deckId, QuickPoll quick)
    {
        var slide = await SlideNumberAsync(quick) ?? quick.AskedOnNumber;
        if (quick.Preset is QuickPreset.Cloud or QuickPreset.Text)
        {
            await openGone.PublishGoneAsync(deckId, slide, quick.Id, quick.Preset);
            return;
        }
        await gone.PublishGoneAsync(deckId, slide, quick.Id);
    }

    // What a word cloud or short text's view carries of its quick poll, dismissed or not.
    public async Task<QuickOpen> OpenOfAsync(Guid quickId)
        => await OpenOfAsync(await db.QuickPolls.AsNoTracking().SingleAsync(q => q.Id == quickId));

    // The same for the quick poll that a round of an open response belongs to, or null when the round is a slide's.
    public async Task<QuickOpen?> OpenOfRoundAsync(Guid roundId)
    {
        var quick = await (
            from round in db.OpenRounds
            join response in db.OpenResponses on round.OpenResponseId equals response.Id
            join asked in db.QuickPolls on response.QuickPollId equals asked.Id
            where round.Id == roundId
            select asked).AsNoTracking().SingleOrDefaultAsync();
        return quick == null ? null : await OpenOfAsync(quick);
    }

    // The activity entry's words for a closed quick poll; slide is null when it has been deleted.
    public static string ClosedSummary(int? slide, int answered)
        => $"closed a quick poll on {(slide == null ? "a deleted slide" : $"slide {slide}")} with {(answered == 1 ? "1 answer" : $"{answered} answers")}";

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
        return view with { Quick = await ControlOfAsync(quick) };
    }

    // The question on the quick poll's row, "" when none was typed. PollReader reads only the layouts that run poll rounds.
    public static string QuestionOf(QuickPoll quick)
    {
        using var slots = JsonDocument.Parse(quick.SlotsJson);
        return slots.RootElement.TryGetProperty("question", out var asked) ? asked.GetString() ?? "" : "";
    }

    private async Task<QuickOpen> OpenOfAsync(QuickPoll quick) => new(await ControlOfAsync(quick), QuestionOf(quick));

    private async Task<QuickControl> ControlOfAsync(QuickPoll quick)
        => new(quick.Id.ToString(), quick.Preset, quick.Typed, quick.Small, quick.DismissedAt != null, await SavedAsync(quick));

    // From the row: a slide only while the saved one exists. A save waits only while its talk is live: a mark left on an
    // ended one, by an instance that stopped before adding the slide, leaves the poll to be saved again.
    public async Task<QuickSaved> SavedAsync(QuickPoll quick)
    {
        if (quick.SavedSlideId is { } saved && await db.Slides.AnyAsync(s => s.Id == saved && s.DeletedAt == null))
        {
            return QuickSaved.Slide;
        }
        return quick.SaveRequestedAt != null && await db.AudienceSessions.AnyAsync(s => s.Id == quick.SessionId && s.EndedAt == null)
            ? QuickSaved.Waiting
            : QuickSaved.None;
    }
}
