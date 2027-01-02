using System.Text.Json;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.OpenResponses;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Slides.Layouts;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Clock;
using SlideWorks.WebApi.Infrastructure.Database;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.OpenResponses.Contracts;
using SlideWorks.WebApi.Features.OpenResponses.Data;
using SlideWorks.WebApi.Features.QuickPolls;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Features.Slides;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Realtime;

namespace SlideWorks.WebApi.Features.OpenResponses;

// The presenter's control view of a word-cloud or open-text slide and its open, close and new-round actions
// (open-response-control.json), the agent's open and close (D7), opening on arrival and closing on leaving (D5), and
// closing every open round when the live session ends (D12). A deck the caller can't see is 404 and one they can't present
// is 403. Every check runs before anything is written, so a refused action changes nothing. Results stay live (D14): a round
// shows its entries from the moment it opens, and there is no reveal. Each change bumps the round's revision and publishes
// the slide's event.
//
// A round opened on a slide with a `limit` slot gets LimitMs and ClosesAt, both kept after it closes. CloseDueAsync closes
// it when that time has passed and AddTimeAsync moves it. After a commit that opens, extends or closes a round with a
// limit, IRoundDeadlines.Changed is called.
[RegisterPerRequest]
public class OpenResponseControls(
    AppDbContext db,
    OpenQuestions questions,
    IDeckAccess access,
    ICurrentActor actor,
    IAudienceSessions sessions,
    IWordCloudPublisher wordClouds,
    IOpenTextPublisher openTexts,
    IRoundDeadlines deadlines,
    QuickPollViews quickViews,
    TimeProvider clock)
{
    public const string NOT_LIVE = "not_live";
    public const string NOT_AN_OPEN_RESPONSE = "Open-response slide not found";
    private const string LIMIT_SLOT = "limit";
    private const string QUESTION_SLOT = "question";
    private const int ADDED_SECONDS = 10;

    public async Task<OpenResponseControlView> ViewAsync(string deckId, int slide)
    {
        await RequirePresenterAsync(deckId);
        return await ViewOfAsync(await LocateAsync(deckId, slide));
    }

    public async Task<OpenResponseControlView> OpenAsync(string deckId, int slide)
    {
        await RequirePresenterAsync(deckId);
        return await ChangeAsync(deckId, slide, agentKind: null, WithOpenRound);
    }

    public async Task<OpenResponseControlView> CloseAsync(string deckId, int slide)
    {
        await RequirePresenterAsync(deckId);
        return await ChangeAsync(deckId, slide, agentKind: null, WithClosedRound);
    }

    public async Task<OpenResponseControlView> NewRoundAsync(string deckId, int slide)
    {
        await RequirePresenterAsync(deckId);
        return await ChangeAsync(deckId, slide, agentKind: null, WithNextRound);
    }

    public async Task<OpenResponseControlView> AddTimeAsync(string deckId, int slide, int? seconds)
    {
        await RequirePresenterAsync(deckId);
        if (seconds != ADDED_SECONDS)
        {
            throw new BadRequestException($"seconds: must be {ADDED_SECONDS}");
        }
        return await ChangeAsync(deckId, slide, agentKind: null, WithMoreTime);
    }

    // Closes a round whose time has run out, RoundDeadlines.Grace after it did, as closing by hand does, and says whether
    // it closed it. The round is read again under the deck's lock, so one that was meanwhile closed (by hand or by another
    // instance) or given more time is left alone. Nothing is published: AnnounceClosedAsync does that.
    public async Task<bool> CloseDueAsync(Guid roundId)
    {
        if (await OwnerOfAsync(roundId) is not { } owner)
        {
            return false;
        }
        await using var transaction = await db.Database.BeginTransactionAsync();
        await db.LockAsync(RoundLock(owner.DeckId));
        var round = await db.OpenRounds.SingleOrDefaultAsync(r => r.Id == roundId && r.OpenedAt != null && r.ClosedAt == null);
        if (round?.ClosesAt is not { } closesAt || closesAt + RoundDeadlines.Grace > clock.GetUtcNow())
        {
            return false;
        }
        MarkClosed(round);
        await db.SaveChangesAsync();
        await transaction.CommitAsync();
        return true;
    }

    // Publishes the slide of a round that CloseDueAsync closed, as it stands now. A slide since deleted has nothing to
    // publish.
    public async Task AnnounceClosedAsync(Guid roundId)
    {
        if (await OwnerOfAsync(roundId) is { DeletedAt: null } owner)
        {
            await PublishAsync(owner.DeckId, owner.Position + 1, owner.Kind, CancellationToken.None);
        }
    }

    // Invariant: every read-then-write of an open-response round of the deck (its Revision, the first round of a slide that
    // has none yet, closing the other slides' rounds on arrival, closing all of them at session end, a guest's entries
    // beside the check that the round takes them) is serialised per deck. Per deck, not per round, because arrival and session end write other slides'
    // rounds. Take it first, inside the transaction. SQLite's BEGIN IMMEDIATE does this on its own.
    public static string RoundLock(string deckId) => $"open-round:{deckId}";

    // An agent needs edit access, not the right to present, and a slide of the tool's kind (D7).
    public async Task<OpenResponseControlView> OpenAsAgentAsync(string deckId, int slide, OpenResponseKind kind)
    {
        await RequireEditorAsync(deckId);
        return await ChangeAsync(deckId, slide, kind, WithOpenRound);
    }

    public async Task<OpenResponseControlView> CloseAsAgentAsync(string deckId, int slide, OpenResponseKind kind)
    {
        await RequireEditorAsync(deckId);
        return await ChangeAsync(deckId, slide, kind, WithClosedRound);
    }

    // The presenter is on the slide: every other slide's open round in the live session closes, and this slide's round opens
    // when the session has none for it yet, so coming back to a slide does not reopen it.
    public async Task ArriveAsync(string deckId, int slide, CancellationToken cancellationToken)
    {
        List<(OpenRound Round, OpenResponseKind Kind, int? Slide)> leaving;
        Located? opened;
        OpenRound? started = null;
        await using (var transaction = await db.Database.BeginTransactionAsync(cancellationToken))
        {
            await db.LockAsync(RoundLock(deckId), cancellationToken);
            if (await LiveSessionAsync(deckId) is not { } session)
            {
                return;
            }
            // The slide that stays open and its question come from one read: a move committed between two could close the
            // arriving slide's round and not reopen it.
            var own = await questions.OnSlideAsync(deckId, slide, cancellationToken);
            var staying = own?.SlideId ?? (await SlideAsync(deckId, slide))?.Id;
            leaving = await OpenRoundsAsync(deckId, session, staying, cancellationToken);
            leaving.ForEach(open => MarkClosed(open.Round));
            var arriving = own != null ? await LocateAsync(deckId, own, session) : null;
            opened = arriving is { Current: null } ? arriving : null;
            if (opened != null)
            {
                started = Insert(opened, session, 1);
            }
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        }
        Wake([started, .. leaving.Select(left => left.Round)]);
        await PublishAsync(deckId, leaving, cancellationToken);
        if (opened != null)
        {
            await PublishAsync(deckId, slide, opened.Kind, cancellationToken);
        }
    }

    // The live session is ending: every open round in it closes, keeping its entries.
    public async Task EndSessionAsync(string deckId, Guid sessionId, CancellationToken cancellationToken)
    {
        List<(OpenRound Round, OpenResponseKind Kind, int? Slide)> open;
        await using (var transaction = await db.Database.BeginTransactionAsync(cancellationToken))
        {
            await db.LockAsync(RoundLock(deckId), cancellationToken);
            open = await OpenRoundsAsync(deckId, sessionId, exceptSlide: null, cancellationToken);
            open.ForEach(found => MarkClosed(found.Round));
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        }
        Wake([.. open.Select(found => found.Round)]);
        await PublishAsync(deckId, open, cancellationToken);
    }

    // The latest round in the live session, and its rows, of the word cloud or open question at this slide, a quick poll's
    // included. 404 when there is none.
    public async Task<Located> LocateAsync(string deckId, int slide)
        => await LocateAsync(deckId, await questions.AtAsync(deckId, slide), await LiveSessionAsync(deckId));

    // The same for a question already found, in the given session: a quick poll's can be read from its row also when it is
    // dismissed. 404 when found is null.
    public async Task<Located> LocateAsync(string deckId, OpenQuestionAt? found, Guid? session)
    {
        var at = found ?? throw new NotFoundException(NOT_AN_OPEN_RESPONSE);
        var response = at.ResponseId is { } responseId ? await db.OpenResponses.SingleAsync(r => r.Id == responseId) : null;
        var current = response == null || session == null
            ? null
            : await db.OpenRounds.Where(r => r.OpenResponseId == response.Id && r.SessionId == session).OrderByDescending(r => r.Number).FirstOrDefaultAsync();
        var rows = current == null ? [] : await db.OpenEntries.Where(e => e.RoundId == current.Id).ToListAsync();
        return new Located(deckId, at, response, session, current, rows);
    }

    // Publishes the slide's event and reads its control view back.
    public async Task<OpenResponseControlView> AnnounceAsync(Located located)
    {
        await PublishAsync(located.DeckId, located.Slide, located.Kind, CancellationToken.None);
        return await ViewOfAsync(located);
    }

    // The control entries of a round and the rows behind each (D11): a word is every row with its text key, numbered by
    // count descending then text key, shown in the casing of its earliest row; an answer is its guest's row, numbered by
    // when the guest first sent (Arrival), so a number never changes when later answers arrive. An entry is hidden only when every
    // row behind it is, as the audience sees it, so a row sent after a hide shows the entry again.
    public static IReadOnlyList<(ControlEntry Entry, IReadOnlyList<OpenEntry> Rows)> EntriesOf(OpenResponseKind kind, IReadOnlyList<OpenEntry> rows)
        => kind == OpenResponseKind.WordCloud
            ? [.. rows.GroupBy(row => row.TextKey, StringComparer.Ordinal)
                .Select(word => (Key: word.Key, Rows: (IReadOnlyList<OpenEntry>)[.. word], Count: word.Select(row => row.GuestId).Distinct(StringComparer.Ordinal).Count()))
                .OrderByDescending(word => word.Count)
                .ThenBy(word => word.Key, StringComparer.Ordinal)
                .Select((word, index) => (new ControlEntry(index + 1, word.Rows.OrderBy(row => row.Arrival).ThenBy(row => row.Position).ThenBy(row => row.Text, StringComparer.Ordinal).First().Text, word.Count, word.Rows.All(row => row.HiddenAt != null)), word.Rows))]
            : [.. rows.GroupBy(row => row.GuestId, StringComparer.Ordinal)
                .OrderBy(guest => guest.Min(row => row.Arrival))
                .ThenBy(guest => guest.Key, StringComparer.Ordinal)
                .Select((guest, index) => (Answer: guest.MinBy(row => row.Position)!, Rows: (IReadOnlyList<OpenEntry>)[.. guest], Number: index + 1))
                .Select(guest => (new ControlEntry(guest.Number, guest.Answer.Text, null, guest.Rows.All(row => row.HiddenAt != null)), guest.Rows))];

    // One write transaction (EF begins SQLite's BEGIN IMMEDIATE) around the read, the checks and the write, so two calls on
    // the same slide can't both pass a check. The change returns the slide as it now stands, or null when nothing changed;
    // the event goes out only after the commit.
    private async Task<OpenResponseControlView> ChangeAsync(string deckId, int slide, OpenResponseKind? agentKind, Func<Located, Located?> change)
    {
        Located located;
        Located? changed;
        await using (var transaction = await db.Database.BeginTransactionAsync())
        {
            await db.LockAsync(RoundLock(deckId));
            // Slide-only: a quick poll is not opened, closed or extended from a slide's routes or tools.
            located = await LocateAsync(deckId, await questions.OnSlideAsync(deckId, slide), await LiveSessionAsync(deckId));
            if (agentKind is { } kind)
            {
                RequireAgentSlide(located, kind);
            }
            changed = change(located);
            if (changed != null)
            {
                await db.SaveChangesAsync();
                await transaction.CommitAsync();
            }
        }
        if (changed == null)
        {
            return await ViewOfAsync(located);
        }
        // The round before the change too: a new round closes it, and the next one may have no limit.
        Wake(located.Current, changed.Current);
        return await AnnounceAsync(changed);
    }

    private Task<Owner?> OwnerOfAsync(Guid roundId) => (
        from round in db.OpenRounds
        join response in db.OpenResponses on round.OpenResponseId equals response.Id
        join slide in db.Slides on response.SlideId equals slide.Id
        where round.Id == roundId
        select new Owner(response.DeckId, response.Kind, slide.Position, slide.DeletedAt)).SingleOrDefaultAsync();

    // Wakes the deadline service when a round that changed has a deadline.
    private void Wake(params OpenRound?[] changed)
    {
        if (changed.Any(round => round?.ClosesAt != null))
        {
            deadlines.Changed();
        }
    }

    // Opens round 1 when the session has no round for the slide; an open round is returned unchanged.
    private Located? WithOpenRound(Located located)
    {
        var session = located.Session ?? throw new ConflictException(NOT_LIVE);
        if (located.Current == null)
        {
            return located with { Current = Insert(located, session, 1) };
        }
        return PhaseOf(located.Current) == OpenResponsePhase.Open ? null : throw new ConflictException(OpenRoundChecks.WRONG_PHASE);
    }

    private Located WithClosedRound(Located located)
    {
        if (located.Session == null)
        {
            throw new ConflictException(NOT_LIVE);
        }
        if (located.Current == null || PhaseOf(located.Current) != OpenResponsePhase.Open)
        {
            throw new ConflictException(OpenRoundChecks.WRONG_PHASE);
        }
        MarkClosed(located.Current);
        return located;
    }

    private Located WithMoreTime(Located located)
    {
        // At ClosesAt there is still time, as for an answer.
        if (located.Current is not { ClosesAt: { } closesAt } current || PhaseOf(current) != OpenResponsePhase.Open || clock.GetUtcNow() > closesAt)
        {
            throw new ConflictException(OpenRoundChecks.WRONG_PHASE);
        }
        current.ClosesAt = closesAt.AddSeconds(ADDED_SECONDS);
        current.LimitMs += ADDED_SECONDS * 1000;
        return located;
    }

    // Closes the slide's round when it is open, then opens the next number with no entries.
    private Located WithNextRound(Located located)
    {
        var session = located.Session ?? throw new ConflictException(NOT_LIVE);
        var current = located.Current ?? throw new ConflictException(OpenRoundChecks.WRONG_PHASE);
        if (PhaseOf(current) == OpenResponsePhase.Open)
        {
            MarkClosed(current);
        }
        return located with { Current = Insert(located, session, current.Number + 1), Rows = [] };
    }

    private async Task RequireEditorAsync(string deckId)
    {
        if (!await access.CanEditAsync(deckId, actor))
        {
            throw new NotFoundException(DeckReader.NOT_FOUND);
        }
    }

    private static void RequireAgentSlide(Located located, OpenResponseKind kind)
    {
        if (located.Kind != kind)
        {
            throw new NotFoundException(NOT_AN_OPEN_RESPONSE);
        }
        if (located.Session == null)
        {
            throw new ConflictException($"{NOT_LIVE}: the deck is not live; a person starts the audience session with Go live");
        }
    }

    private Task<Slide?> SlideAsync(string deckId, int slide)
        => db.Slides.AsNoTracking().SingleOrDefaultAsync(s => s.DeckId == deckId && s.DeletedAt == null && s.Position == slide - 1);

    private async Task<Guid?> LiveSessionAsync(string deckId)
        => await sessions.ForDeckAsync(deckId) is { Phase: AudiencePhase.Live, SessionId: { } id } ? Guid.Parse(id) : null;

    // The open rounds of the deck's open-response slides in the session, but not the excepted slide's, with the slide number
    // to publish (null for a slide since deleted, which has no number).
    private async Task<List<(OpenRound Round, OpenResponseKind Kind, int? Slide)>> OpenRoundsAsync(string deckId, Guid session, Guid? exceptSlide, CancellationToken cancellationToken)
    {
        var open = await (
            from round in db.OpenRounds
            join response in db.OpenResponses on round.OpenResponseId equals response.Id
            join slide in db.Slides on response.SlideId equals slide.Id
            where response.DeckId == deckId && round.SessionId == session && round.OpenedAt != null && round.ClosedAt == null && response.SlideId != exceptSlide
            select new { round, response.Kind, slide.Position, slide.DeletedAt }).ToListAsync(cancellationToken);
        return [.. open.Select(found => (found.round, found.Kind, found.DeletedAt == null ? found.Position + 1 : (int?)null))];
    }

    private OpenRound Insert(Located located, Guid session, int number)
    {
        var response = located.Response;
        if (response == null)
        {
            response = new OpenResponse { Id = Guid.NewGuid(), DeckId = located.DeckId, SlideId = located.At.SlideId, QuickPollId = located.At.QuickPollId, Kind = located.Kind };
            db.OpenResponses.Add(response);
        }
        var now = clock.GetUtcNow();
        var limit = LimitSecondsOf(located.At.SlotsJson);
        var round = new OpenRound
        {
            Id = Guid.NewGuid(),
            OpenResponseId = response.Id,
            SessionId = session,
            Number = number,
            Question = QuestionOf(located.At.SlotsJson),
            OpenedAt = now,
            LimitMs = limit * 1000,
            ClosesAt = limit is { } seconds ? now.AddSeconds(seconds) : null,
        };
        db.OpenRounds.Add(round);
        return round;
    }

    private void MarkClosed(OpenRound round)
    {
        round.ClosedAt = clock.GetUtcNow();
        round.Revision++;
    }

    private async Task PublishAsync(string deckId, List<(OpenRound Round, OpenResponseKind Kind, int? Slide)> rounds, CancellationToken cancellationToken)
    {
        foreach (var (_, kind, slide) in rounds)
        {
            if (slide is { } number)
            {
                await PublishAsync(deckId, number, kind, cancellationToken);
            }
        }
    }

    private Task PublishAsync(string deckId, int slide, OpenResponseKind kind, CancellationToken cancellationToken) => kind == OpenResponseKind.WordCloud
        ? wordClouds.PublishAsync(deckId, slide, cancellationToken)
        : openTexts.PublishAsync(deckId, slide, cancellationToken);

    // The presenter's view of what was located. A quick poll's carries Quick and Question.
    public async Task<OpenResponseControlView> ViewOfAsync(Located located)
    {
        var view = RoundViewOf(located, clock.GetUtcNow());
        if (located.At.QuickPollId is not { } quickId)
        {
            return view;
        }
        var open = await quickViews.OpenOfAsync(quickId);
        return view with { Quick = open.Quick, Question = open.Question };
    }

    private static OpenResponseControlView RoundViewOf(Located located, DateTimeOffset now)
    {
        var current = located.Current;
        var phase = current == null ? OpenResponsePhase.Draft : PhaseOf(current);
        return new OpenResponseControlView(
            located.Kind,
            phase,
            phase == OpenResponsePhase.Draft ? null : current!.Id.ToString(),
            current?.Number ?? 1,
            current?.Revision ?? 0,
            OpenResponseResults.Live,
            OpenResponseOpens.Arrival,
            true,
            located.Rows.Select(row => row.GuestId).Distinct(StringComparer.Ordinal).Count(),
            [.. EntriesOf(located.Kind, located.Rows).Select(found => found.Entry)],
            phase == OpenResponsePhase.Open ? RoundClocks.Of(current!.ClosesAt, current.LimitMs, now) : null,
            LimitSecondsOf(located.At.SlotsJson));
    }

    private static OpenResponsePhase PhaseOf(OpenRound round) => round switch
    {
        { ClosedAt: not null } => OpenResponsePhase.Closed,
        { OpenedAt: not null } => OpenResponsePhase.Open,
        _ => OpenResponsePhase.Draft,
    };

    // Every word-cloud and open-text slide has the slot: both layouts require it.
    private static string QuestionOf(string slotsJson)
    {
        using var slots = JsonDocument.Parse(slotsJson);
        if (!slots.RootElement.TryGetProperty(QUESTION_SLOT, out var question) || question.GetString() is not { } text)
        {
            throw new InvalidOperationException("A word-cloud or open-text slide is stored without its question.");
        }

        return text;
    }

    // Null without the slot. The slot's validation keeps it a whole number, which may be written as 30.0.
    private static int? LimitSecondsOf(string slotsJson)
    {
        using var slots = JsonDocument.Parse(slotsJson);
        return slots.RootElement.TryGetProperty(LIMIT_SLOT, out var limit) ? (int)limit.GetDouble() : null;
    }

    public async Task RequirePresenterAsync(string deckId)
    {
        if (!await access.CanViewAsync(deckId, actor))
        {
            throw new NotFoundException(DeckReader.NOT_FOUND);
        }
        if (!await access.CanPresentAsync(deckId, actor))
        {
            throw new ForbiddenException("Only someone who can present the deck can run its open responses");
        }
    }

    // The deck and slide a round belongs to.
    private sealed record Owner(string DeckId, OpenResponseKind Kind, int Position, DateTimeOffset? DeletedAt);

    // An open-response record and its latest round in the live session, with that round's rows. Response is null
    // until the first round opens; Session is null when the deck is not live; Current is null when the session has
    // no round for the slide yet.
    public sealed record Located(string DeckId, OpenQuestionAt At, OpenResponse? Response, Guid? Session, OpenRound? Current, IReadOnlyList<OpenEntry> Rows)
    {
        public OpenResponseKind Kind => At.Kind;

        // The 1-based slide number.
        public int Slide => At.Slide;
    }
}
