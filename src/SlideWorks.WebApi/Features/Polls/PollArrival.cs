using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Polls.Questions;
using SlideWorks.Core.Polls;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Features.Polls;

// The arrival rule (V4, D2, D12): what the presenter reaching a slide does to polls. "Leaving" is worked out from the
// session's unclosed round against the slide reached, never from a remembered previous slide, because presentation states
// can arrive out of order. One read answers everything the no-change paths need: the deck's open session, its unclosed
// round's slide and whether it was opened, and the slide reached with its layout, its opens setting and whether it has any
// round in the session. Then:
//   - not live, or the unclosed round is on the slide reached: nothing;
//   - a round really open on another slide: IPolls.CloseAsync on that slide;
//   - a poll with opens onArrival and no round row in this session: IPolls.OpenAsync, which discards a draft elsewhere first;
//   - a poll with opens onArrival whose round is closed, when the presenter has moved onto it: IPolls.ReopenAsync, so the
//     room can answer it again. A state that only repeats the slide never reopens it, so a Close pressed there holds.
// A question is a poll here (SW-10 C4). A last closed round that is no longer current (PollReader.IsCurrent) is history, so
// IPolls.OpenAsync starts the next one. That also holds for a poll that was a question when its last round ran.
// A draft is never touched here: it stays until Open or New round on another slide, or the end of the session, discards it.
// A refusal from IPolls (ConflictException: arrival raced a presenter's button or another arrival) and a slide that stopped
// being a poll under it (NotFoundException) are expected and logged; the next state settles it. Anything else is thrown to
// the observer. Each automatic open, close or reopen first asks isCurrent (when given) and does nothing when it says no: the
// observer's arrival generation (see PollArrivalObserver) has moved on, so a stale arrival has no say. Calls IPolls only; IPolls knows nothing of this. Per request, because it uses the database.
[RegisterPerRequest(For = typeof(IPollArrival))]
public class PollArrival(AppDbContext db, IPolls polls, ILogger<PollArrival> logger) : IPollArrival
{
    public async Task ArrivedAsync(string deckId, int slide, bool moved, Func<Task<bool>>? isCurrent = null)
    {
        var position = slide - 1;
        var facts = await db.AudienceSessions.AsNoTracking()
            .Where(s => s.DeckId == deckId && s.EndedAt == null)
            .Select(s => new
            {
                SessionId = s.Id,
                UnclosedSlideId = db.PollRounds.Where(r => r.SessionId == s.Id && r.Kind == PollKind.Slide && r.ClosedAt == null).Select(r => r.SlideId).FirstOrDefault(),
                UnclosedOpened = db.PollRounds.Where(r => r.SessionId == s.Id && r.Kind == PollKind.Slide && r.ClosedAt == null).Any(r => r.OpenedAt != null),
                SlideId = db.Slides.Where(x => x.DeckId == deckId && x.DeletedAt == null && x.Position == position).Select(x => (Guid?)x.Id).FirstOrDefault(),
                Layout = db.Slides.Where(x => x.DeckId == deckId && x.DeletedAt == null && x.Position == position).Select(x => x.Layout).FirstOrDefault(),
            })
            .Select(f => new
            {
                f.SessionId,
                f.UnclosedSlideId,
                f.UnclosedOpened,
                f.SlideId,
                f.Layout,
                Opens = db.Polls.Where(p => p.SlideId == f.SlideId).Select(p => (PollOpens?)p.Opens).FirstOrDefault(),
                HasRound = db.PollRounds.Any(r => r.SlideId == f.SlideId && r.SessionId == f.SessionId && r.Kind == PollKind.Slide),
                LastShape = db.PollRounds.Where(r => r.SlideId == f.SlideId && r.SessionId == f.SessionId && r.Kind == PollKind.Slide && r.OpenedAt != null && r.ClosedAt != null)
                    .OrderByDescending(r => r.Number).Select(r => r.Shape).FirstOrDefault(),
            })
            .SingleOrDefaultAsync();

        if (facts == null || (facts.UnclosedSlideId != null && facts.UnclosedSlideId == facts.SlideId))
        {
            return;
        }
        if (facts.UnclosedSlideId is { } left && facts.UnclosedOpened)
        {
            await CloseLeftAsync(deckId, left, isCurrent);
        }
        if (facts.SlideId is not { } slideId || !QuestionTypes.RunsRounds(facts.Layout!) || facts.Opens != PollOpens.OnArrival)
        {
            return;
        }
        if (!facts.HasRound)
        {
            await TryAsync(deckId, slide, "open", () => polls.OpenAsync(deckId, slide), isCurrent);
        }
        else if (moved)
        {
            // A poll's last round is current when it has no shape, which the read above answers. A question's takes its texts.
            var history = QuestionTypes.Find(facts.Layout!) is null
                ? !PollReader.IsCurrent(new PollRound { Shape = facts.LastShape }, shape: null)
                : await IsHistoryAsync(slideId, facts.SessionId);
            if (history)
            {
                await TryAsync(deckId, slide, "open", () => polls.OpenAsync(deckId, slide), isCurrent);
            }
            else
            {
                await TryAsync(deckId, slide, "reopen", () => polls.ReopenAsync(deckId, slide), isCurrent);
            }
        }
    }

    // Whether the question's last closed round in the session is no longer current.
    private async Task<bool> IsHistoryAsync(Guid slideId, Guid sessionId)
    {
        var last = await db.PollRounds.AsNoTracking()
            .Where(r => r.SlideId == slideId && r.SessionId == sessionId && r.Kind == PollKind.Slide && r.OpenedAt != null && r.ClosedAt != null)
            .OrderByDescending(r => r.Number)
            .FirstOrDefaultAsync();
        if (last == null)
        {
            return false;
        }
        var now = await db.Slides.AsNoTracking().Where(s => s.Id == slideId).Select(s => new { s.Layout, s.SlotsJson }).SingleAsync();
        return !PollReader.IsCurrent(last, now.Layout, now.SlotsJson);
    }

    // The round left behind is closed by its slide's number now. A slide deleted while its round was open has no number, so
    // its round stays open until the session ends (Polls.EndSessionAsync closes it).
    private async Task CloseLeftAsync(string deckId, Guid slideId, Func<Task<bool>>? isCurrent)
    {
        var left = await db.Slides.AsNoTracking().Where(s => s.Id == slideId && s.DeletedAt == null).Select(s => (int?)s.Position).SingleOrDefaultAsync();
        if (left is not { } leftPosition)
        {
            logger.LogWarning("Arrival left the open poll round on deleted slide {SlideId} of deck {DeckId} open", slideId, deckId);
            return;
        }
        await TryAsync(deckId, leftPosition + 1, "close", () => polls.CloseAsync(deckId, leftPosition + 1), isCurrent);
    }

    private async Task TryAsync(string deckId, int slide, string action, Func<Task> act, Func<Task<bool>>? isCurrent)
    {
        try
        {
            if (isCurrent != null && !await isCurrent())
            {
                logger.LogInformation("Arrival's {Action} of the poll on slide {Slide} of deck {DeckId} was skipped: a newer arrival has been recorded", action, slide, deckId);
                return;
            }
            await act();
        }
        catch (ConflictException refused)
        {
            logger.LogInformation(refused, "Arrival's {Action} of the poll on slide {Slide} of deck {DeckId} was refused: {Code}", action, slide, deckId, refused.Message);
        }
        catch (NotFoundException missing)
        {
            logger.LogInformation(missing, "Arrival's {Action} found no poll on slide {Slide} of deck {DeckId}", action, slide, deckId);
        }
    }
}
