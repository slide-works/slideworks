using System.Text.Json;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.OpenResponses;
using SlideWorks.Core.Polls;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Infrastructure.Database;
using SlideWorks.WebApi.Features.Join;
using SlideWorks.WebApi.Features.OpenResponses.Contracts;
using SlideWorks.WebApi.Features.OpenResponses.Data;
using SlideWorks.WebApi.Features.Translations;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Realtime;

namespace SlideWorks.WebApi.Features.OpenResponses;

// A guest's view of an open-text slide and their one answer (open-text.json, D13). A code with no live session is 404
// no_session. The view only needs that session: a phone with no cookie still reads the round, and the shared GET sets one.
// A submit with no cookie, or from a guest who has not joined, is the same 404, so a guessed code and a guessed guest
// learn the same thing. A submit is then counted by OpenResponseLimiter, refused while the round is not the open one the
// phone saw, and refused by OpenTextRules, before anything is written. One row per guest, at position 0. Its wall number
// is 1-based in arrival order (OpenEntry.Arrival, which an update leaves alone), so sending again keeps the number.
[RegisterPerRequest]
public class OpenAnswers(AppDbContext db, OpenQuestions questions, IAudienceSessions sessions, OpenResponseLimiter limiter, IOpenTextPublisher publisher, GuestSlideLanguage languages, TimeProvider clock)
{
    // Whether an open-text question, a slide's or a quick poll's, is what the guest GET should read here. A code with no live session is left to the
    // word-cloud GET, which answers no_session for either layout.
    public async Task<bool> IsOpenTextAsync(string code, int slide, CancellationToken cancellationToken)
    {
        var found = await sessions.FindAsync(code);
        if (found is not { Phase: AudiencePhase.Live, SessionId: not null })
        {
            return false;
        }
        return await questions.AtAsync(found.DeckId, slide, cancellationToken) is { Kind: OpenResponseKind.OpenText };
    }

    public async Task<GuestResponseView> ViewAsync(string code, int slide, string? guestId, string? language, CancellationToken cancellationToken)
    {
        var seated = await LiveAsync(code);
        var loaded = await RoundAsync(seated, slide, language, cancellationToken);
        return ViewOf(loaded, guestId) with { Clock = ClockOf(loaded) };
    }

    public async Task<StoredText> SubmitAsync(string code, int slide, string guestId, TextRequest request, CancellationToken cancellationToken)
    {
        // When the request reached the server, read before anything waits.
        var arrived = clock.GetUtcNow();
        var seated = await SeatAsync(code, guestId, cancellationToken);
        limiter.Take(guestId, code, slide);
        var quickDismissed = await OpenRoundChecks.QuickRoundDismissedAsync(db, seated.DeckId, seated.SessionId, request.Round, cancellationToken);
        if (quickDismissed == true)
        {
            throw new ConflictException(OpenRoundChecks.WRONG_PHASE);
        }
        var quick = quickDismissed != null;
        var round = await RoundAsync(seated, slide, null, cancellationToken);
        await OpenRoundChecks.RequireInTimeAsync(db, seated.DeckId, seated.SessionId, request.Round, arrived, cancellationToken);
        var ranOut = await OpenRoundChecks.NamedRoundTimedOutAsync(db, await questions.OnSlideAsync(seated.DeckId, slide, cancellationToken), OpenResponseKind.OpenText, seated.SessionId, request.Round, arrived, cancellationToken);
        if (!ranOut)
        {
            OpenRoundChecks.RequireCurrent(ViewOf(round, guestId), request.Round, request.Revision, limited: quick || round.ClosesAt != null);
        }
        OpenRoundChecks.RequireValid(OpenTextRules.Check(request.Text));
        var text = OpenTextRules.Collapse(request.Text);
        if ((ranOut ? Guid.Parse(request.Round) : round.RoundId) is not { } roundId)
        {
            throw new ConflictException(OpenRoundChecks.WRONG_PHASE);
        }
        await StoreAsync(seated.DeckId, roundId, guestId, text, quick ? null : request.Revision, arrived, cancellationToken);
        await publisher.PublishAsync(seated.DeckId, slide, cancellationToken);
        return new StoredText(text);
    }

    // The audience copy leaves hidden answers out. The presenter copy keeps every answer and its hidden flag. Revealed
    // stays true: a round opens already showing its answers (D14), and there is no reveal. Null when the deck is no
    // longer live, or the slide is no longer open-text: ending the session and changing the layout publish nothing.
    public async Task<(OpenTextTally Audience, OpenTextTally Presenter)?> TalliesAsync(string deckId, int slide, CancellationToken cancellationToken)
    {
        var found = await sessions.ForDeckAsync(deckId);
        if (found is not { Phase: AudiencePhase.Live, SessionId: not null })
        {
            return null;
        }
        if (await questions.AtAsync(deckId, slide, cancellationToken) is not { Kind: OpenResponseKind.OpenText } at)
        {
            return null;
        }
        var round = await RoundAsync(new Seat(deckId, Guid.Parse(found.SessionId)), at, null, cancellationToken);
        var answers = AnswersOf(round);
        WallAnswer[] audience = [.. answers.Where(answer => !answer.Hidden).Select(answer => answer with { Hidden = false })];
        var ends = ClockOf(round);
        return (Tally(deckId, slide, round, OpenResponseTarget.Audience, audience) with { Clock = ends }, Tally(deckId, slide, round, OpenResponseTarget.Presenter, answers) with { Clock = ends });
    }

    private async Task<Seat> LiveAsync(string code)
    {
        if (await sessions.FindAsync(code) is not { Phase: AudiencePhase.Live, SessionId: { } id } found)
        {
            throw new NotFoundException(GuestViews.NO_SESSION);
        }
        return new Seat(found.DeckId, Guid.Parse(id));
    }

    private async Task<Seat> SeatAsync(string code, string? guestId, CancellationToken cancellationToken)
    {
        var seated = await LiveAsync(code);
        var joined = guestId is not null && await db.AudienceJoins.AsNoTracking()
            .AnyAsync(j => j.SessionId == seated.SessionId && j.GuestId == guestId, cancellationToken);
        if (!joined)
        {
            throw new NotFoundException(GuestViews.NO_SESSION);
        }
        return seated;
    }

    private async Task<LoadedRound> RoundAsync(Seat seated, int slide, string? language, CancellationToken cancellationToken)
    {
        if (await questions.AtAsync(seated.DeckId, slide, cancellationToken) is not { Kind: OpenResponseKind.OpenText } at)
        {
            throw new ConflictException(OpenRoundChecks.WRONG_PHASE);
        }
        return await RoundAsync(seated, at, language, cancellationToken);
    }

    private async Task<LoadedRound> RoundAsync(Seat seated, OpenQuestionAt at, string? language, CancellationToken cancellationToken)
    {
        // A slide's question is read in the guest's language. A quick poll's shows as typed, and may be blank.
        var question = at.SlideId is { } slideId
            ? QuestionOf((await languages.MergeAsync(await db.Slides.AsNoTracking().SingleAsync(s => s.Id == slideId, cancellationToken), language)).Slots.GetRawText())
            : TypedQuestionOf(at.SlotsJson);
        var round = await db.OpenRounds.AsNoTracking()
            .Where(r => r.OpenResponseId == at.ResponseId && r.SessionId == seated.SessionId
                && db.OpenResponses.Any(o => o.Id == r.OpenResponseId && o.Kind == OpenResponseKind.OpenText))
            .OrderByDescending(r => r.Number)
            .FirstOrDefaultAsync(cancellationToken);
        if (round is null)
        {
            return new LoadedRound(null, OpenResponsePhase.Draft, 1, 0, question, [], null, null);
        }
        var phase = PhaseOf(round);
        var answers = await AnswersAsync(round.Id, cancellationToken);
        return new LoadedRound(phase == OpenResponsePhase.Draft ? null : round.Id, phase, round.Number, round.Revision, question, answers, round.ClosesAt, round.LimitMs);
    }

    // Arrival order: when each guest first sent. An update of the text does not change it, so the guest's number stays.
    private async Task<IReadOnlyList<LoadedAnswer>> AnswersAsync(Guid roundId, CancellationToken cancellationToken)
    {
        var entries = await OpenTextWall.InArrivalOrder(db.OpenEntries.AsNoTracking(), roundId)
            .Select(e => new { e.Id, e.GuestId, e.Text, Hidden = e.HiddenAt != null })
            .ToListAsync(cancellationToken);
        return [.. entries.Select(entry => new LoadedAnswer(entry.Id, entry.GuestId, entry.Text, entry.Hidden))];
    }

    private async Task StoreAsync(string deckId, Guid roundId, string guestId, string text, int? revision, DateTimeOffset arrived, CancellationToken cancellationToken)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        await db.LockAsync(OpenResponseControls.RoundLock(deckId), cancellationToken);
        var round = await db.OpenRounds.SingleAsync(r => r.Id == roundId, cancellationToken);
        await OpenRoundChecks.RequireStorableAsync(sessions, deckId, round, arrived);
        // No revision for a quick poll's round, as with a limit: the round's id is what ties the text to it.
        if (revision != null && round.ClosesAt == null && round.Revision != revision)
        {
            throw new ConflictException(OpenRoundChecks.STALE);
        }
        var entry = await db.OpenEntries.SingleOrDefaultAsync(e => e.RoundId == roundId && e.GuestId == guestId && e.Position == 0, cancellationToken);
        if (entry is null)
        {
            var last = await db.OpenEntries.Where(e => e.RoundId == roundId).MaxAsync(e => (long?)e.Arrival, cancellationToken);
            db.OpenEntries.Add(new OpenEntry
            {
                Id = Guid.NewGuid(),
                RoundId = roundId,
                GuestId = guestId,
                Position = 0,
                Text = text,
                TextKey = OpenTextRules.KeyOf(text),
                Arrival = (last ?? 0) + 1,
            });
        }
        else
        {
            entry.Text = text;
            entry.TextKey = OpenTextRules.KeyOf(text);
        }
        round.Revision++;
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
    }

    // A closed round keeps its end, but only an open one has a clock.
    private RoundClock? ClockOf(LoadedRound round)
        => round.Phase == OpenResponsePhase.Open ? RoundClocks.Of(round.ClosesAt, round.LimitMs, clock.GetUtcNow()) : null;

    private static GuestResponseView ViewOf(LoadedRound round, string? guestId)
    {
        var mine = guestId is null ? "" : round.Answers.FirstOrDefault(answer => answer.GuestId == guestId)?.Text ?? "";
        return new GuestResponseView(
            OpenResponseKind.OpenText,
            round.Phase,
            round.Phase == OpenResponsePhase.Draft ? null : round.RoundId?.ToString(),
            round.Number,
            round.Revision,
            round.Question,
            true,
            round.Answers.Count,
            null,
            mine);
    }

    private static IReadOnlyList<WallAnswer> AnswersOf(LoadedRound round)
        => OpenTextWall.Number(round.Answers.Select(answer => (answer.Text, answer.Hidden)));

    private static OpenTextTally Tally(string deckId, int slide, LoadedRound round, OpenResponseTarget target, IReadOnlyList<WallAnswer> answers)
        => new(
            deckId,
            target,
            slide,
            round.Phase,
            round.Phase == OpenResponsePhase.Draft ? null : round.RoundId?.ToString(),
            round.Number,
            round.Revision,
            true,
            round.Answers.Count,
            answers);

    private static OpenResponsePhase PhaseOf(OpenRound round)
    {
        if (round.OpenedAt is null)
        {
            return OpenResponsePhase.Draft;
        }
        return round.ClosedAt is null ? OpenResponsePhase.Open : OpenResponsePhase.Closed;
    }

    private static string QuestionOf(string slotsJson)
        => TypedQuestionOf(slotsJson) is { Length: > 0 } text
            ? text
            : throw new InvalidOperationException("An open-text slide is stored without its question.");

    private static string TypedQuestionOf(string slotsJson)
    {
        using var document = JsonDocument.Parse(slotsJson);
        return document.RootElement.TryGetProperty("question", out var question) ? question.GetString() ?? "" : "";
    }

    private sealed record Seat(string DeckId, Guid SessionId);

    private sealed record LoadedRound(Guid? RoundId, OpenResponsePhase Phase, int Number, int Revision, string Question, IReadOnlyList<LoadedAnswer> Answers, DateTimeOffset? ClosesAt, int? LimitMs);

    private sealed record LoadedAnswer(Guid Id, string GuestId, string Text, bool Hidden);
}
