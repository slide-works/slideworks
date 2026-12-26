using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Questions;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Activity;
using SlideWorks.WebApi.Features.Clock;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Features.Slides;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Database;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Realtime;

namespace SlideWorks.WebApi.Features.Polls;

// A question slide (SW-10) runs the same lifecycle. Opening writes the round's Shape, and a closed round that is no longer
// current (PollReader.IsCurrent) is history: the slide is a draft of the next round (C4).
//
// The poll lifecycle (V4): open, close, reveal, show answer and new round on the deck's live audience session, and the
// presenter's view. Each action resolves the slide and runs every check inside one write transaction before it writes
// anything, so a refused action (ConflictException with a PollRefusals code, or 404 for a slide that is not a poll) changes
// nothing. A change records its activity entry in that transaction; after the commit, and never inside it, it calls
// IAudienceRelay.RefreshAsync and then IPollPublisher.PublishAsync, one after the other.
//
// No unique-index failure is caught: EF begins a SQLite transaction with BEGIN IMMEDIATE, which takes the write lock before
// the phase is read, so a second Open or New round waits, re-reads the rows under the lock and is refused (wrong_phase or
// another_poll_open) before it writes; the partial index can't be reached from one process.
//
// A draft row (OpenedAt null) exists only after New round on a manual poll. Opening or starting a round on one slide
// discards another slide's draft first (ClosedAt with no Final); its number stays used up. Close writes ClosedAt,
// JoinedAtClose and Final from the answer rows in one transaction, and the answer writer re-checks ClosedAt inside its own
// commit, so an answer is either in Final or refused. Ending the live session calls EndSessionAsync, which closes an open
// round the same way and discards a draft. Arrival is IPollArrival's: this class knows nothing of it.
//
// A round opened on a poll with a limit (SW-11 C1) gets ClosesAt and LimitMs; reopening starts the full limit again, and
// closing keeps both. RoundDeadlines closes it through CloseDueAsync, and AddTimeAsync moves it. After a commit that
// changes a deadline, IRoundDeadlines.Changed is called.
//
// Per request.
[RegisterPerRequest(For = typeof(IPolls))]
public class Polls(
    AppDbContext db,
    PollReader reader,
    PollRows rows,
    IAudienceRoster roster,
    IActivityLog activity,
    IAudienceRelay relay,
    IPollPublisher publisher,
    ICurrentActor actor,
    IRoundDeadlines deadlines,
    TimeProvider clock) : IPolls
{
    private const int ADDED_SECONDS = 10;

    // Who the change log names when time ran out: no person did it.
    private const string SYSTEM_ACTOR = "SlideWorks";

    public async Task<PollControlView> OpenAsync(string deckId, int slide)
    {
        PollRound opened;
        await using (var transaction = await db.Database.BeginTransactionAsync())
        {
            await LockDeckAsync(deckId);
            var (poll, settings) = await RequirePollAsync(deckId, slide);
            var session = await reader.LiveSessionAsync(deckId) ?? throw new ConflictException(PollRefusals.NOT_LIVE);
            var rounds = await reader.RoundsAsync(poll.Id, session, tracked: true);
            var shape = PollReader.ShapeOf(poll.Layout, poll.SlotsJson);
            var draft = Phase(rounds, poll) == PollPhase.Draft ? rounds.SingleOrDefault(r => r.ClosedAt == null) : throw new ConflictException(PollRefusals.WRONG_PHASE);
            var other = await OtherSlidesRoundAsync(session, poll.Id);

            var now = clock.GetUtcNow();
            await DiscardAsync(other, now);
            if (draft != null)
            {
                draft.OpenedAt = now;
                draft.Shape = shape;
            }
            else
            {
                draft = new PollRound { Id = Guid.NewGuid(), PollId = await rows.SlidePollIdAsync(poll.Id), Kind = PollKind.Slide, SlideId = poll.Id, SessionId = session, Number = PollReader.NextNumber(rounds), OpenedAt = now, Shape = shape };
                db.PollRounds.Add(draft);
            }
            StartClock(draft, settings, now);
            opened = draft;
            await db.SaveChangesAsync();
            await RecordAsync(deckId, $"opened poll on slide {slide}");
            await transaction.CommitAsync();
        }
        Wake(opened);
        return await AnnounceAsync(deckId, slide);
    }

    public async Task<PollControlView> CloseAsync(string deckId, int slide)
    {
        PollRound closed;
        await using (var transaction = await db.Database.BeginTransactionAsync())
        {
            await LockDeckAsync(deckId);
            var (poll, _) = await RequirePollAsync(deckId, slide);
            var round = await OpenRoundOnAsync(deckId, poll.Id) ?? throw new ConflictException(PollRefusals.WRONG_PHASE);
            closed = round;
            var answered = await CloseRoundAsync(round, poll);
            await RecordAsync(deckId, ClosedSummary(slide, answered));
            await transaction.CommitAsync();
        }
        Wake(closed);
        return await AnnounceAsync(deckId, slide);
    }

    public async Task<PollControlView> RevealAsync(string deckId, int slide)
    {
        await using (var transaction = await db.Database.BeginTransactionAsync())
        {
            await LockDeckAsync(deckId);
            var (poll, settings) = await RequirePollAsync(deckId, slide);
            var round = await OpenRoundOnAsync(deckId, poll.Id) ?? throw new ConflictException(PollRefusals.WRONG_PHASE);
            if (PollVisibility.RoomSees(settings.Results, round.RevealedAt != null, closed: false))
            {
                throw new ConflictException(PollRefusals.ALREADY_VISIBLE);
            }
            round.RevealedAt = clock.GetUtcNow();
            await db.SaveChangesAsync();
            await RecordAsync(deckId, $"revealed results of poll on slide {slide}");
            await transaction.CommitAsync();
        }
        return await AnnounceAsync(deckId, slide);
    }

    // On a round whose answer is already shown, it succeeds and changes nothing: no write, no activity, no publish.
    public async Task<PollControlView> ShowAnswerAsync(string deckId, int slide)
    {
        bool shown;
        await using (var transaction = await db.Database.BeginTransactionAsync())
        {
            await LockDeckAsync(deckId);
            var (poll, settings) = await RequirePollAsync(deckId, slide);
            var session = await reader.LiveSessionAsync(deckId);
            var rounds = session == null ? [] : await reader.RoundsAsync(poll.Id, session.Value, tracked: true);
            if (Phase(rounds, poll) != PollPhase.Closed)
            {
                throw new ConflictException(PollRefusals.WRONG_PHASE);
            }
            // A poll has a correct option, a guess its real number (SW-10 C6); 0 is a real number.
            if (settings.Correct == null && settings.Answer == null)
            {
                throw new ConflictException(PollRefusals.NO_CORRECT);
            }
            var round = rounds.Last(PollReader.IsClosed);
            shown = round.AnswerShownAt != null;
            if (!shown)
            {
                round.AnswerShownAt = clock.GetUtcNow();
                await db.SaveChangesAsync();
                await RecordAsync(deckId, $"showed answer of poll on slide {slide}");
                await transaction.CommitAsync();
            }
        }
        return shown ? await ViewAsync(deckId, slide) : await AnnounceAsync(deckId, slide);
    }

    public async Task<PollControlView> NewRoundAsync(string deckId, int slide)
    {
        int number;
        PollRound next;
        await using (var transaction = await db.Database.BeginTransactionAsync())
        {
            await LockDeckAsync(deckId);
            var (poll, settings) = await RequirePollAsync(deckId, slide);
            var session = await reader.LiveSessionAsync(deckId);
            var rounds = session == null ? [] : await reader.RoundsAsync(poll.Id, session.Value, tracked: true);
            var shape = PollReader.ShapeOf(poll.Layout, poll.SlotsJson);
            if (session == null || Phase(rounds, poll) != PollPhase.Closed)
            {
                throw new ConflictException(PollRefusals.WRONG_PHASE);
            }
            var other = await OtherSlidesRoundAsync(session.Value, poll.Id);

            var now = clock.GetUtcNow();
            await DiscardAsync(other, now);
            number = PollReader.NextNumber(rounds);
            var opened = settings.Opens == PollOpens.OnArrival ? now : (DateTimeOffset?)null;
            next = new PollRound { Id = Guid.NewGuid(), PollId = await rows.SlidePollIdAsync(poll.Id), Kind = PollKind.Slide, SlideId = poll.Id, SessionId = session.Value, Number = number, OpenedAt = opened, Shape = opened == null ? null : shape };
            if (opened != null)
            {
                StartClock(next, settings, now);
            }
            db.PollRounds.Add(next);
            await db.SaveChangesAsync();
            await RecordAsync(deckId, $"started round {number} of poll on slide {slide}");
            await transaction.CommitAsync();
        }
        Wake(next);
        return await AnnounceAsync(deckId, slide);
    }

    public async Task<PollControlView> ReopenAsync(string deckId, int slide)
    {
        int number;
        PollRound reopened;
        await using (var transaction = await db.Database.BeginTransactionAsync())
        {
            await LockDeckAsync(deckId);
            var (poll, settings) = await RequirePollAsync(deckId, slide);
            var session = await reader.LiveSessionAsync(deckId);
            var rounds = session == null ? [] : await reader.RoundsAsync(poll.Id, session.Value, tracked: true);
            if (session == null || Phase(rounds, poll) != PollPhase.Closed)
            {
                throw new ConflictException(PollRefusals.WRONG_PHASE);
            }
            var other = await OtherSlidesRoundAsync(session.Value, poll.Id);

            var now = clock.GetUtcNow();
            await DiscardAsync(other, now);
            var round = rounds.Last(PollReader.IsClosed);
            reopened = round;
            StartClock(round, settings, now);
            round.ClosedAt = null;
            round.JoinedAtClose = null;
            round.Final = null;
            round.AnswerShownAt = null;
            number = round.Number;
            await db.SaveChangesAsync();
            await RecordAsync(deckId, $"reopened round {number} of poll on slide {slide}");
            await transaction.CommitAsync();
        }
        Wake(reopened);
        return await AnnounceAsync(deckId, slide);
    }

    public async Task<PollControlView> AddTimeAsync(string deckId, int slide, int? seconds)
    {
        if (seconds != ADDED_SECONDS)
        {
            throw new BadRequestException($"seconds: must be {ADDED_SECONDS}");
        }
        await using (var transaction = await db.Database.BeginTransactionAsync())
        {
            await LockDeckAsync(deckId);
            var (poll, _) = await RequirePollAsync(deckId, slide);
            var round = await OpenRoundOnAsync(deckId, poll.Id) ?? throw new ConflictException(PollRefusals.WRONG_PHASE);
            await db.LockAsync(RoundLock(round.Id));
            // The same instant as the answers' rule: at ClosesAt there is still time.
            if (round.ClosesAt is not { } closesAt || clock.GetUtcNow() > closesAt)
            {
                throw new ConflictException(PollRefusals.WRONG_PHASE);
            }
            round.ClosesAt = closesAt.AddSeconds(ADDED_SECONDS);
            round.LimitMs += ADDED_SECONDS * 1000;
            await db.SaveChangesAsync();
            await RecordAsync(deckId, $"added {ADDED_SECONDS} seconds to poll on slide {slide}");
            await transaction.CommitAsync();
        }
        deadlines.Changed();
        return await AnnounceAsync(deckId, slide);
    }

    public async Task<bool> CloseDueAsync(Guid roundId)
    {
        var deckId = await db.PollRounds.AsNoTracking()
            .Where(r => r.Id == roundId)
            .Join(db.Polls, r => r.PollId, p => p.Id, (_, p) => p.DeckId)
            .SingleOrDefaultAsync();
        if (deckId == null)
        {
            return false;
        }
        await using (var transaction = await db.Database.BeginTransactionAsync())
        {
            await LockDeckAsync(deckId);
            // Read again under the lock: another instance or the presenter may have closed it, or added time.
            var round = await db.PollRounds.SingleOrDefaultAsync(r => r.Id == roundId && r.OpenedAt != null && r.ClosedAt == null);
            if (round?.ClosesAt is not { } closesAt || closesAt + RoundDeadlines.Grace > clock.GetUtcNow())
            {
                return false;
            }
            var poll = await db.Slides.FindAsync(round.SlideId) ?? throw new InvalidOperationException($"Poll round {round.Id} has no slide.");
            var slide = poll.DeletedAt == null ? (int?)poll.Position + 1 : null;
            var answered = await CloseRoundAsync(round, poll);
            var where = slide == null ? "a deleted slide" : $"slide {slide}";
            await activity.RecordAsync(deckId, new ActivityEntry(SYSTEM_ACTOR, ActorKind.Person, ActorVia.Web, Tool: null, $"closed poll on {where} when time ran out with {Answers(answered)}", ActorUserId: null));
            await transaction.CommitAsync();
        }
        return true;
    }

    public async Task AnnounceClosedAsync(Guid roundId)
    {
        var found = await db.PollRounds.AsNoTracking()
            .Where(r => r.Id == roundId)
            .Join(db.Slides, r => r.SlideId, s => s.Id, (_, s) => new { s.DeckId, s.Position, s.DeletedAt })
            .SingleOrDefaultAsync();
        if (found == null)
        {
            return;
        }
        try
        {
            await relay.RefreshAsync(found.DeckId);
        }
        finally
        {
            // A slide deleted since has no number to publish.
            if (found.DeletedAt == null)
            {
                await publisher.PublishAsync(found.DeckId, found.Position + 1);
            }
        }
    }

    public Task<PollControlView?> ControlAsync(string deckId, int slide) => reader.ControlAsync(deckId, slide);

    // Ending the live session (LiveCommands.EndAsync, with the session it is ending, before it ends it): an open round is
    // closed with its Final, as Close does, and a draft is discarded. Does nothing when the session has no unclosed round. A
    // round on a slide that has since been deleted is closed but not published, since it has no slide number. It refreshes
    // and publishes but reads no view, since the caller needs none.
    public async Task EndSessionAsync(string deckId, Guid sessionId)
    {
        int? slide;
        PollRound ended;
        await using (var transaction = await db.Database.BeginTransactionAsync())
        {
            await LockDeckAsync(deckId);
            if (await rows.OpenRoundAsync(sessionId) is not { } round)
            {
                return;
            }
            ended = round;
            var poll = await db.Slides.FindAsync(round.SlideId) ?? throw new InvalidOperationException($"Poll round {round.Id} has no slide.");
            slide = poll.DeletedAt == null ? poll.Position + 1 : null;
            if (round.OpenedAt == null)
            {
                await DiscardAsync(round, clock.GetUtcNow());
            }
            else
            {
                var answered = await CloseRoundAsync(round, poll);
                await RecordAsync(deckId, slide == null ? $"closed poll on a deleted slide with {Answers(answered)}" : ClosedSummary(slide.Value, answered));
            }
            await transaction.CommitAsync();
        }
        Wake(ended);
        if (slide != null)
        {
            await relay.RefreshAsync(deckId);
            await publisher.PublishAsync(deckId, slide.Value);
        }
    }

    // Invariant: one poll write per deck at a time, so the phase read, the partial unique index on an unclosed round per
    // session and the draft discard cannot interleave across pods. Taken first in every poll write transaction.
    private Task LockDeckAsync(string deckId) => db.LockAsync(DeckLock(deckId));

    // Taken first in every poll and Q&A write transaction, then the round locks (poll-round, then qa-round, in round id order).
    public static string DeckLock(string deckId) => $"poll:{deckId}";

    public static string RoundLock(Guid roundId) => $"poll-round:{roundId}";

    // The slide's phase in the session from its rounds: the unclosed round's (draft or open), else closed when the last round
    // that was opened is still current for the slide, else draft. A discarded draft is not a phase of its own.
    private static PollPhase Phase(IReadOnlyList<PollRound> rounds, Slide slide)
    {
        if (rounds.SingleOrDefault(r => r.ClosedAt == null) is { } unclosed)
        {
            return unclosed.OpenedAt == null ? PollPhase.Draft : PollPhase.Open;
        }
        return rounds.LastOrDefault(PollReader.IsClosed) is { } last && PollReader.IsCurrent(last, slide.Layout, slide.SlotsJson) ? PollPhase.Closed : PollPhase.Draft;
    }

    // A round without a limit has no deadline, so nothing is looked up again for it.
    private void Wake(PollRound round)
    {
        if (round.ClosesAt != null)
        {
            deadlines.Changed();
        }
    }

    // The full limit from now, or no clock without one.
    private static void StartClock(PollRound round, PollSettings settings, DateTimeOffset now)
    {
        round.LimitMs = settings.Limit * 1000;
        round.ClosesAt = settings.Limit is { } seconds ? now.AddSeconds(seconds) : null;
    }

    private static string ClosedSummary(int slide, int answered) => $"closed poll on slide {slide} with {Answers(answered)}";

    private static string Answers(int count) => count == 1 ? "1 answer" : $"{count} answers";

    // The slide at that number, or 404 when it is not a poll (PollAccess.NOT_A_POLL, as a GET of it gives).
    private async Task<(Slide Slide, PollSettings Settings)> RequirePollAsync(string deckId, int slide)
        => await reader.SlideAsync(deckId, slide) ?? throw new NotFoundException(PollAccess.NOT_A_POLL);

    // The live session's open round when it is on this slide, tracked, else null (not live, draft, closed, or another slide's).
    private async Task<PollRound?> OpenRoundOnAsync(string deckId, Guid slideId)
        => await reader.LiveSessionAsync(deckId) is { } session && await rows.OpenRoundAsync(session) is { OpenedAt: not null } round && round.SlideId == slideId
            ? round
            : null;

    // The session's unclosed round on another slide: a draft to discard, or null. A round that is really open there refuses.
    private async Task<PollRound?> OtherSlidesRoundAsync(Guid session, Guid slideId)
    {
        var other = await rows.OpenRoundAsync(session);
        if (other == null || other.SlideId == slideId)
        {
            return null;
        }
        return other.OpenedAt == null ? other : throw new ConflictException(PollRefusals.ANOTHER_POLL_OPEN);
    }

    // Ends a draft with no Final and no JoinedAtClose. Saved here, before a caller adds the session's next unclosed round,
    // because the partial unique index allows one.
    private async Task DiscardAsync(PollRound? draft, DateTimeOffset now)
    {
        if (draft == null)
        {
            return;
        }
        draft.ClosedAt = now;
        await db.SaveChangesAsync();
    }

    // Sets ClosedAt, JoinedAtClose (the roster's count) and Final, counted from the answer rows with the slide's texts now.
    // Runs inside the caller's transaction. Returns how many answered.
    private async Task<int> CloseRoundAsync(PollRound round, Slide poll)
    {
        // Invariant: Final counts exactly the answers that were accepted. The answer writer takes this lock for its commit and
        // re-checks ClosedAt under it, so an answer is either committed before this read or refused after ClosedAt is set.
        await db.LockAsync(RoundLock(round.Id));
        var final = await FinalAsync(round, poll);
        round.ClosedAt = clock.GetUtcNow();
        round.JoinedAtClose = await roster.CountAsync(round.SessionId.ToString());
        round.Final = final;
        await db.SaveChangesAsync();
        return final.Answered;
    }

    // A question is counted by its type (SW-10 C4), which leaves out an answer that no longer fits the slide, dots included.
    private async Task<PollFinal> FinalAsync(PollRound round, Slide poll)
    {
        var (_, texts) = PollReader.ContentOf(poll.Layout, poll.SlotsJson);
        if (QuestionTypes.Find(poll.Layout) is { } type)
        {
            // Read on this context's connection: a second one, taken while this one holds the locks, could wait for a free
            // connection that those waiting on the locks have.
            var values = await db.PollAnswers.AsNoTracking().Where(a => a.RoundId == round.Id).Select(a => a.Values).ToListAsync();
            var tally = QuestionCounting.Of(type, PollReader.AskOf(poll.Layout, poll.SlotsJson)!, texts.Count, values);
            return new PollFinal(texts, [], tally.Answered, tally.Results, tally.Guesses);
        }
        var answers = await db.PollAnswers.Where(a => a.RoundId == round.Id).Select(a => a.Picks).ToListAsync();
        var counts = texts.Select((_, position) => answers.Count(picks => picks.Contains(position))).ToList();
        return new PollFinal(texts, counts, answers.Count);
    }

    private Task RecordAsync(string deckId, string summary) => activity.RecordAsync(deckId, ActivityEntry.By(actor, tool: null, summary));

    // After the commit: the audience state, then the poll events, one after the other, then the caller's view.
    private async Task<PollControlView> AnnounceAsync(string deckId, int slide)
    {
        await relay.RefreshAsync(deckId);
        await publisher.PublishAsync(deckId, slide);
        return await ViewAsync(deckId, slide);
    }

    private async Task<PollControlView> ViewAsync(string deckId, int slide)
        => await reader.ControlAsync(deckId, slide) ?? throw new NotFoundException(PollAccess.NOT_A_POLL);
}
