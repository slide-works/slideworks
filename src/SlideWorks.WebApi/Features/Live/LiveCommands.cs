using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Join;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Activity;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Look.Views;
using SlideWorks.WebApi.Features.OpenResponses;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Qa;
using SlideWorks.WebApi.Features.QuickPolls;
using SlideWorks.WebApi.Features.Quiz;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Features.Translations;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Database;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Realtime.Presenting;

namespace SlideWorks.WebApi.Features.Live;

// Go live, End and the live state (J2). Every check (who may see the deck, who owns it) runs before any write, so a refused
// call changes nothing. Go live is idempotent: it opens a session (and its Q&A round), or returns the one that is open.
[RegisterPerRequest]
public class LiveCommands(
    AppDbContext db,
    ICurrentActor actor,
    IDeckAccess access,
    IActivityLog activity,
    IDeckEvents events,
    IAudienceRelay relay,
    IAudienceRoster roster,
    IReadingIn readingIn,
    IAudienceSessions sessions,
    IPresentations presentations,
    IJoinUrls joinUrls,
    IPolls polls,
    IQuizRounds quizRounds,
    QuizArrivals quizArrivals,
    QuickPollArrivals quickArrivals,
    IQuickPollSaves quickSaves,
    IQaRounds qaRounds,
    IReactions reactions,
    OpenResponseControls openResponses,
    IDeckTranslations translations,
    TimeProvider clock)
{
    public async Task<LiveView> GetAsync(string deckId)
    {
        var deck = await RequireOwnerAsync(deckId);
        // The phase rule lives in IAudienceSessions only: live is its answer, not a query of this class.
        var found = await sessions.ForDeckAsync(deckId);
        return await ViewAsync(deck, found?.Phase == AudiencePhase.Live ? Guid.Parse(found.SessionId!) : null);
    }

    public async Task<LiveView> GoLiveAsync(string deckId)
    {
        var deck = await RequireOwnerAsync(deckId);
        // Idempotent, so a repeat call also brings back a presentation state a restart dropped. It runs before the session
        // row is written, so a failure here leaves no open session behind.
        await presentations.StartAsync(deckId);
        var open = await OpenSessionAsync(deckId);
        if (open == null)
        {
            // A talk that starts, or starts again, with a quiz on screen starts it at its start screen, before its run is made.
            await presentations.ToQuizStartAsync(deckId);
            // Timers that ran in a rehearsal start by themselves again.
            await presentations.ToLiveCountdownAsync(deckId);
            // Nobody picked in a rehearsal stays picked.
            await presentations.ToLiveWheelsAsync(deckId);
        }
        var (sessionId, opened) = open == null ? await OpenAsync(deckId) : (open.Value, false);
        if (opened)
        {
            // After the session row exists and before the first live state goes out, so that state already carries the
            // round. Only the call that opened the session opens it: a second Go live on a live deck opens nothing.
            await qaRounds.OpenAsync(deckId, sessionId);
            await relay.StartedAsync(deckId);
            await roster.OpenedAsync(deckId, sessionId.ToString());
            // A presentation already on a quiz changed before there was a session, and nothing will say so again.
            await quizArrivals.ArriveAsync(deckId);
            readingIn.Changed(deckId);
            await activity.RecordAsync(deckId, ActivityEntry.By(actor, tool: null, "went live"));
            await events.PublishAsync(new LiveChanged(deckId));
        }
        return await ViewAsync(deck, sessionId);
    }

    public async Task EndAsync(string deckId)
    {
        await RequireOwnerAsync(deckId);
        var session = await db.AudienceSessions.SingleOrDefaultAsync(s => s.DeckId == deckId && s.EndedAt == null);
        if (session == null)
        {
            return;
        }
        // Before the session ends: an open poll round is closed with its final result, and a draft round is discarded (V4).
        await polls.EndSessionAsync(deckId, session.Id);
        await quizRounds.EndSessionAsync(deckId, session.Id);
        await quickArrivals.EndSessionAsync(deckId, session.Id);
        // Then the session's Q&A round is closed, and the reactions still in memory are written (SW-9 Q6, Q7).
        await qaRounds.CloseAsync(deckId, session.Id);
        await reactions.EndSessionAsync(session.Id);
        await openResponses.EndSessionAsync(deckId, session.Id, CancellationToken.None);
        session.EndedAt = clock.GetUtcNow();
        await db.SaveChangesAsync();
        // Again, now that the session has ended and before its roster closes: a move or a due opening that was under the
        // deck's lock when the first call ran saw a live session, and this takes the lock after it. Whatever takes it later
        // sees the session ended. The quick poll's come first: pressing End again does nothing by now, and neither of them
        // fails the end, so nothing the quiz's throws can skip them.
        await quickArrivals.EndSessionAsync(deckId, session.Id);
        // The talk has ended, so the quick polls saved during it become slides (SW-619 C9).
        await quickSaves.ApplyWaitingAsync(deckId, session.Id);
        await quizRounds.EndSessionAsync(deckId, session.Id);
        await roster.ClosedAsync(deckId, session.Id.ToString());
        readingIn.Changed(deckId);
        await relay.EndedAsync(deckId);
        await activity.RecordAsync(deckId, ActivityEntry.By(actor, tool: null, "ended live session"));
        await events.PublishAsync(new LiveChanged(deckId));
    }

    // 404 for a deck the caller can't see, 403 for one they can see but don't own (SW-4 D3).
    private async Task<Deck> RequireOwnerAsync(string deckId)
    {
        if (!await access.CanViewAsync(deckId, actor))
        {
            throw new NotFoundException(DeckReader.NOT_FOUND);
        }
        if (!await access.CanPresentAsync(deckId, actor))
        {
            throw new ForbiddenException("Only the deck's owner can go live");
        }
        return await db.Decks.AsNoTracking().SingleAsync(d => d.Id == deckId);
    }

    private async Task<Guid?> OpenSessionAsync(string deckId)
        => await db.AudienceSessions.AsNoTracking()
            .Where(s => s.DeckId == deckId && s.EndedAt == null)
            .Select(s => (Guid?)s.Id)
            .SingleOrDefaultAsync();

    private async Task<(Guid Id, bool Created)> OpenAsync(string deckId)
    {
        await using var transaction = await db.Database.BeginTransactionAsync();
        await db.LockAsync($"deck:{deckId}");
        if (!await db.Decks.AnyAsync(d => d.Id == deckId))
        {
            throw new NotFoundException(DeckReader.NOT_FOUND);
        }
        if (await OpenSessionAsync(deckId) is { } open)
        {
            await transaction.CommitAsync();
            return (open, false);
        }
        var session = new AudienceSession { Id = Guid.NewGuid(), DeckId = deckId, StartedAt = clock.GetUtcNow() };
        db.AudienceSessions.Add(session);
        await db.SaveChangesAsync();
        await transaction.CommitAsync();
        return (session.Id, true);
    }

    private async Task<LiveView> ViewAsync(Deck deck, Guid? sessionId)
    {
        var live = sessionId != null;
        var overrides = ChromeOverridesView.From(deck.ChromeJson);
        return new LiveView(
            sessionId?.ToString(),
            deck.JoinCode,
            JoinCodes.Display(deck.JoinCode),
            joinUrls.JoinUrl(deck.JoinCode),
            joinUrls.HostLabel(),
            live,
            live ? await roster.JoinedAsync(sessionId!.Value.ToString()) : 0,
            overrides.JoinBar,
            overrides.Captions,
            ScreenCaptionsView.From(overrides, await translations.ForDeckAsync(deck.Id)),
            live ? await readingIn.CurrentAsync(deck.Id) : null);
    }
}
