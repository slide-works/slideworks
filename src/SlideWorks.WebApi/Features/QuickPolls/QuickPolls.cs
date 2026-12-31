using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Quick;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Activity;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Features.QuickPolls.Contracts;
using SlideWorks.WebApi.Features.QuickPolls.Data;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Database;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Realtime.Presenting;
using PollWrites = SlideWorks.WebApi.Features.Polls.Polls;

namespace SlideWorks.WebApi.Features.QuickPolls;

// The presenter's actions on quick polls (C2, C5). Each checks everything inside one write transaction, behind the deck's
// poll lock, before it writes, so a refused action changes nothing. After the commit, and never inside it, it calls
// IAudienceRelay.RefreshAsync and then publishes: the view of the slide the quick poll was asked on, or, for a dismissed
// one, the gone event.
//
// Start also holds the live lock quick-poll:<deck id>, the arrival rule's, and reads the presenter's position inside it,
// before any database lock: a move that lands after that read is seen by its own arrival, which then closes this poll.
// Lock order: quick-poll, deck:<id>, poll:<id>, the round's.
//
// Per request.
[RegisterPerRequest(For = typeof(IQuickPolls))]
public class QuickPolls(
    AppDbContext db,
    PollReader reader,
    QuickPollRows rows,
    QuickPollViews views,
    ILiveLocks locks,
    IPresentations presentations,
    IActivityLog activity,
    IAudienceRelay relay,
    IPollPublisher publisher,
    ICurrentActor actor,
    TimeProvider clock) : IQuickPolls
{
    public async Task<QuickPollView> StartAsync(string deckId, StartQuickPoll start)
    {
        var content = StartChecks.ContentOf(start);
        QuickPoll quick;
        QuickPoll? replaced;
        await using (await locks.AcquireAsync(LiveKeys.QuickPollLock(deckId)))
        {
            // Outside the transaction: the registry takes database locks of its own.
            var at = (await presentations.GetAsync(deckId))?.Slide;
            await using var transaction = await db.Database.BeginTransactionAsync();
            await db.LockAsync($"deck:{deckId}");
            await LockPollsAsync(deckId);
            var session = await LiveSessionAsync(deckId);
            var slide = at == start.Slide
                ? await db.Slides.AsNoTracking()
                    .Where(s => s.DeckId == deckId && s.DeletedAt == null && s.Position == start.Slide - 1)
                    .Select(s => new { s.Id, s.Layout })
                    .SingleOrDefaultAsync()
                : null;
            if (slide == null)
            {
                throw new ConflictException(QuickPollRefusals.SLIDE_MOVED);
            }
            if (StartChecks.HasOwnQuestion(slide.Layout))
            {
                throw new ConflictException(QuickPollRefusals.SLIDE_HAS_QUESTION);
            }
            replaced = await rows.CurrentAsync(session);
            if (replaced != null && await IsOpenAsync(replaced))
            {
                throw new ConflictException(QuickPollRefusals.QUICK_POLL_OPEN);
            }

            var now = clock.GetUtcNow();
            if (replaced != null)
            {
                replaced.DismissedAt = now;
                // Before the new row is added: a session has one quick poll that is not dismissed.
                await db.SaveChangesAsync();
            }
            var poll = new Poll
            {
                Id = Guid.NewGuid(),
                Kind = PollKind.Quick,
                DeckId = deckId,
                Pick = PollPick.One,
                Results = content.Results,
                Opens = PollOpens.Manual,
                Privacy = PollPrivacy.Private,
            };
            quick = new QuickPoll
            {
                Id = Guid.NewGuid(),
                PollId = poll.Id,
                DeckId = deckId,
                SessionId = session,
                AskedOnSlideId = slide.Id,
                AskedOnNumber = start.Slide,
                Preset = start.Preset,
                Layout = content.Layout,
                SlotsJson = content.SlotsJson,
                Typed = content.Typed,
                StartedAt = now,
            };
            db.AddRange(poll, quick, RoundOf(quick, number: 1, now));
            await db.SaveChangesAsync();
            await RecordAsync(deckId, $"started a quick poll on slide {start.Slide}");
            await transaction.CommitAsync();
        }
        try
        {
            await relay.RefreshAsync(deckId);
        }
        finally
        {
            // A repeat of a committed action is refused, so these go out also when the phones' refresh failed.
            try
            {
                if (replaced != null)
                {
                    await views.PublishGoneAsync(deckId, replaced);
                }
            }
            finally
            {
                await publisher.PublishAsync(deckId, start.Slide);
            }
        }
        return await ViewAsync(quick);
    }

    public Task<QuickPollView> CloseAsync(string deckId, Guid quickId) => ChangeAsync(deckId, quickId, async quick =>
    {
        if (!await rows.CloseOpenRoundAsync(quick))
        {
            throw new ConflictException(QuickPollRefusals.WRONG_PHASE);
        }
        quick.Small = false;
        if (!await rows.IsKeptAsync(quick))
        {
            quick.DismissedAt = clock.GetUtcNow();
        }
        await db.SaveChangesAsync();
        var answered = (await rows.RoundsAsync(quick.Id))[^1].Final!.Answered;
        await RecordAsync(deckId, QuickPollViews.ClosedSummary(await views.SlideNumberAsync(quick), answered));
    });

    public Task<QuickPollView> RevealAsync(string deckId, Guid quickId) => ChangeAsync(deckId, quickId, async quick =>
    {
        var round = await OpenRoundAsync(quick) ?? throw new ConflictException(QuickPollRefusals.WRONG_PHASE);
        var results = await db.Polls.Where(p => p.Id == quick.PollId).Select(p => p.Results).SingleAsync();
        if (PollVisibility.RoomSees(results, round.RevealedAt != null, closed: false))
        {
            throw new ConflictException(QuickPollRefusals.ALREADY_VISIBLE);
        }
        round.RevealedAt = clock.GetUtcNow();
        await db.SaveChangesAsync();
    });

    public Task<QuickPollView> NewRoundAsync(string deckId, Guid quickId) => ChangeAsync(deckId, quickId, async quick =>
    {
        await RequireClosedAsync(quick);
        var number = PollReader.NextNumber(await rows.RoundsAsync(quick.Id));
        db.PollRounds.Add(RoundOf(quick, number, clock.GetUtcNow()));
        await db.SaveChangesAsync();
    });

    public Task<QuickPollView> BackAsync(string deckId, Guid quickId) => ChangeAsync(deckId, quickId, async quick =>
    {
        await RequireClosedAsync(quick);
        quick.DismissedAt = clock.GetUtcNow();
        await db.SaveChangesAsync();
    });

    public Task<QuickPollView> SizeAsync(string deckId, Guid quickId, QuickPollSize size) => ChangeAsync(deckId, quickId, async quick =>
    {
        if (!await IsOpenAsync(quick))
        {
            throw new ConflictException(QuickPollRefusals.WRONG_PHASE);
        }
        quick.Small = size.Small;
        await db.SaveChangesAsync();
    });

    // Every action on a quick poll that exists: 404, not_live, then wrong_phase for one that is dismissed or of an earlier
    // talk. change makes its own checks before it writes.
    private async Task<QuickPollView> ChangeAsync(string deckId, Guid quickId, Func<QuickPoll, Task> change)
    {
        QuickPoll quick;
        await using (var transaction = await db.Database.BeginTransactionAsync())
        {
            await LockPollsAsync(deckId);
            quick = await rows.FindAsync(deckId, quickId) ?? throw new NotFoundException(QuickPollRefusals.NOT_FOUND);
            if (await LiveSessionAsync(deckId) != quick.SessionId || quick.DismissedAt != null)
            {
                throw new ConflictException(QuickPollRefusals.WRONG_PHASE);
            }
            await change(quick);
            await transaction.CommitAsync();
        }
        try
        {
            await relay.RefreshAsync(deckId);
        }
        finally
        {
            if (quick.DismissedAt != null)
            {
                await views.PublishGoneAsync(deckId, quick);
            }
            // A deleted slide has no number to publish the view of.
            else if (await views.SlideNumberAsync(quick) is { } slide)
            {
                await publisher.PublishAsync(deckId, slide);
            }
        }
        return await ViewAsync(quick);
    }

    private async Task<QuickPollView> ViewAsync(QuickPoll quick)
    {
        var stamp = await views.StampAsync();
        // The stored row, which another screen may have changed since this action committed.
        var stored = await db.QuickPolls.AsNoTracking().SingleAsync(q => q.Id == quick.Id);
        return new QuickPollView(await views.OfAsync(stamp, stored));
    }

    private Task LockPollsAsync(string deckId) => db.LockAsync(PollWrites.DeckLock(deckId));

    private async Task<Guid> LiveSessionAsync(string deckId)
        => await reader.LiveSessionAsync(deckId) ?? throw new ConflictException(QuickPollRefusals.NOT_LIVE);

    // The quick poll's open round, tracked, or null.
    private async Task<PollRound?> OpenRoundAsync(QuickPoll quick)
        => (await rows.RoundsAsync(quick.Id)).SingleOrDefault(r => r.ClosedAt == null);

    private async Task<bool> IsOpenAsync(QuickPoll quick) => await OpenRoundAsync(quick) != null;

    private async Task RequireClosedAsync(QuickPoll quick)
    {
        if (await IsOpenAsync(quick))
        {
            throw new ConflictException(QuickPollRefusals.WRONG_PHASE);
        }
    }

    private static PollRound RoundOf(QuickPoll quick, int number, DateTimeOffset now) => new()
    {
        Id = Guid.NewGuid(),
        PollId = quick.PollId ?? throw new InvalidOperationException($"Quick poll {quick.Id} has no poll."),
        Kind = PollKind.Quick,
        SessionId = quick.SessionId,
        Number = number,
        OpenedAt = now,
        Shape = PollReader.ShapeOf(quick.Layout, quick.SlotsJson),
    };

    private Task RecordAsync(string deckId, string summary) => activity.RecordAsync(deckId, ActivityEntry.By(actor, tool: null, summary));
}
