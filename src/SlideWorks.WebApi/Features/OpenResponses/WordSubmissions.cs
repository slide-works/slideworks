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
using SlideWorks.WebApi.Features.Slides;
using SlideWorks.WebApi.Features.Translations;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Realtime;

namespace SlideWorks.WebApi.Features.OpenResponses;

// A guest's view of a word-cloud slide and their words submit (word-cloud.json, D2, D13, D14). A code with no live
// session is 404 no_session. A submit is refused before any write, in order: no session, guest off the roster, the
// rate limit, a stale or non-open round, then OpenTextRules (which refuses a profane word last).
[RegisterPerRequest]
public class WordSubmissions(AppDbContext db, OpenQuestions questions, IAudienceSessions sessions, OpenResponseLimiter limiter, IWordCloudPublisher publisher, GuestSlideLanguage languages, TimeProvider clock)
{
    public const string NO_GUEST = "no_guest";

    public async Task<GuestResponseView> ViewAsync(string code, int slide, string? guestId, string? language, CancellationToken cancellationToken)
    {
        var live = await LiveAsync(code);
        return await ReadAsync(live, slide, guestId, language, cancellationToken);
    }

    public async Task<StoredWords> SubmitAsync(string code, int slide, string guestId, WordsRequest request, CancellationToken cancellationToken)
    {
        // When the request reached the server, read before anything waits.
        var arrived = clock.GetUtcNow();
        var live = await LiveAsync(code);
        if (!await db.AudienceJoins.AsNoTracking().AnyAsync(j => j.SessionId == live.SessionId && j.GuestId == guestId, cancellationToken))
        {
            throw new NotFoundException(NO_GUEST);
        }

        limiter.Take(guestId, code, slide);

        var quickDismissed = await OpenRoundChecks.QuickRoundDismissedAsync(db, live.DeckId, live.SessionId, request.Round, cancellationToken);
        if (quickDismissed == true)
        {
            throw new ConflictException(OpenRoundChecks.WRONG_PHASE);
        }
        var quick = quickDismissed != null;
        var view = await ReadAsync(live, slide, guestId, null, cancellationToken, sentToQuick: quick);
        await OpenRoundChecks.RequireInTimeAsync(db, live.DeckId, live.SessionId, request.Round, arrived, cancellationToken);
        var ranOut = await OpenRoundChecks.NamedRoundTimedOutAsync(db, await questions.OnSlideAsync(live.DeckId, slide, cancellationToken), OpenResponseKind.WordCloud, live.SessionId, request.Round, arrived, cancellationToken);
        if (!ranOut)
        {
            OpenRoundChecks.RequireCurrent(view, request.Round, request.Revision, limited: quick || view.Clock != null);
        }
        OpenRoundChecks.RequireValid(OpenTextRules.Check(request.Words));

        if ((ranOut ? request.Round : view.Round) is not { } roundKey)
        {
            throw new ConflictException(OpenRoundChecks.WRONG_PHASE);
        }

        var held = await ReplaceAsync(live.DeckId, live.SessionId, Guid.Parse(roundKey), guestId, OpenTextRules.WordsOf(request.Words), quick ? null : request.Revision, arrived, cancellationToken);
        await publisher.PublishAsync(live.DeckId, slide, cancellationToken);
        return new StoredWords(held);
    }

    private async Task<Live> LiveAsync(string code)
    {
        if (await sessions.FindAsync(code) is not { Phase: AudiencePhase.Live, SessionId: { } id } found)
        {
            throw new NotFoundException(GuestViews.NO_SESSION);
        }

        return new Live(found.DeckId, Guid.Parse(id));
    }

    // sentToQuick is set for a send to a quick poll's round: with no word cloud here by now, it has just been dismissed.
    private async Task<GuestResponseView> ReadAsync(Live live, int slide, string? guestId, string? language, CancellationToken cancellationToken, bool sentToQuick = false)
    {
        if (await questions.AtAsync(live.DeckId, slide, cancellationToken) is not { Kind: OpenResponseKind.WordCloud } at)
        {
            throw sentToQuick ? new ConflictException(OpenRoundChecks.WRONG_PHASE) : new NotFoundException(GuestViews.NO_SESSION);
        }

        // A slide's question is read in the guest's language. A quick poll's shows as typed.
        var slotsJson = at.SlideId is { } slideId
            ? (await languages.MergeAsync(await db.Slides.AsNoTracking().SingleAsync(s => s.Id == slideId, cancellationToken), language)).Slots.GetRawText()
            : at.SlotsJson;
        var question = QuestionOf(slotsJson);
        var round = await db.OpenRounds.AsNoTracking()
            .Where(r => r.OpenResponseId == at.ResponseId && r.SessionId == live.SessionId
                && db.OpenResponses.Any(o => o.Id == r.OpenResponseId && o.Kind == OpenResponseKind.WordCloud))
            .OrderByDescending(r => r.Number)
            .FirstOrDefaultAsync(cancellationToken);
        if (round?.OpenedAt == null)
        {
            return new GuestResponseView(
                OpenResponseKind.WordCloud,
                OpenResponsePhase.Draft,
                null,
                round?.Number ?? 1,
                round?.Revision ?? 0,
                question,
                true,
                0,
                [],
                null);
        }

        var entries = await db.OpenEntries.AsNoTracking()
            .Where(e => e.RoundId == round.Id)
            .Select(e => new { e.GuestId, e.Position, e.Text })
            .ToListAsync(cancellationToken);
        var mine = guestId == null
            ? []
            : entries.Where(e => e.GuestId == guestId).OrderBy(e => e.Position).Select(e => e.Text).ToArray();
        return new GuestResponseView(
            OpenResponseKind.WordCloud,
            round.ClosedAt == null ? OpenResponsePhase.Open : OpenResponsePhase.Closed,
            round.Id.ToString(),
            round.Number,
            round.Revision,
            question,
            true,
            entries.Select(e => e.GuestId).Distinct().Count(),
            mine,
            null,
            round.ClosedAt == null ? RoundClocks.Of(round.ClosesAt, round.LimitMs, clock.GetUtcNow()) : null);
    }

    // Deletes this guest's rows and inserts the new set, in one transaction. A word one typo from a word other guests sent
    // is stored under that word's key (SW-606), and a word keeps the casing of the earliest row (by arrival) already stored for its key, so the
    // group shows one spelling. The round is checked again here so a round closed by hand, or moved on, after the read writes nothing.
    private async Task<IReadOnlyList<string>> ReplaceAsync(
        string deckId,
        Guid sessionId,
        Guid roundId,
        string guestId,
        IReadOnlyList<string> words,
        int? revision,
        DateTimeOffset arrived,
        CancellationToken cancellationToken)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        await db.LockAsync(OpenResponseControls.RoundLock(deckId), cancellationToken);
        var round = await db.OpenRounds.SingleAsync(r => r.Id == roundId, cancellationToken);
        if (round.SessionId != sessionId)
        {
            throw new ConflictException(OpenRoundChecks.WRONG_PHASE);
        }
        await OpenRoundChecks.RequireStorableAsync(sessions, deckId, round, arrived);

        // No revision for a quick poll's round, as with a limit: the round's id is what ties the words to it.
        if (revision != null && round.ClosesAt == null && round.Revision != revision)
        {
            throw new ConflictException(OpenRoundChecks.STALE);
        }

        var saved = await db.OpenEntries.AsNoTracking()
            .Where(e => e.RoundId == roundId)
            .OrderBy(e => e.Arrival)
            .ThenBy(e => e.Position)
            .Select(e => new { e.GuestId, e.TextKey, e.Text, e.Arrival })
            .ToListAsync(cancellationToken);
        var first = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var entry in saved)
        {
            first.TryAdd(entry.TextKey, entry.Text);
        }

        // A near miss joins the word most other guests hold; this guest's old words are being replaced, so they don't count.
        var known = saved
            .Where(e => e.GuestId != guestId)
            .GroupBy(e => e.TextKey, StringComparer.Ordinal)
            .OrderByDescending(g => g.Select(e => e.GuestId).Distinct(StringComparer.Ordinal).Count())
            .ThenBy(g => g.Key, StringComparer.Ordinal)
            .Select(g => g.Key)
            .ToList();
        // The guest keeps the place of their first send; a guest with no rows yet comes after every row in the round.
        var arrival = saved.Where(e => e.GuestId == guestId).Select(e => (long?)e.Arrival).Min() ?? (saved.Count == 0 ? 0 : saved.Max(e => e.Arrival)) + 1;
        await db.OpenEntries.Where(e => e.RoundId == roundId && e.GuestId == guestId).ExecuteDeleteAsync(cancellationToken);
        var held = new List<string>(words.Count);
        var mine = new HashSet<string>(StringComparer.Ordinal);
        foreach (var word in words)
        {
            var key = OpenTextRules.GroupKeyOf(OpenTextRules.KeyOf(word), known);
            if (!mine.Add(key))
            {
                continue;
            }

            known.Add(key);
            var text = first.TryGetValue(key, out var casing) ? casing : word;
            first.TryAdd(key, text);
            db.OpenEntries.Add(new OpenEntry
            {
                Id = Guid.NewGuid(),
                RoundId = roundId,
                GuestId = guestId,
                Position = held.Count,
                Text = text,
                TextKey = key,
                Arrival = arrival,
            });
            held.Add(text);
        }

        round.Revision++;
        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return held;
    }

    private static string QuestionOf(string slotsJson)
    {
        using var document = JsonDocument.Parse(slotsJson);
        if (!document.RootElement.TryGetProperty("question", out var question) || question.GetString() is not { } text)
        {
            throw new InvalidOperationException("A word-cloud slide has no question slot.");
        }

        return text;
    }

    private readonly record struct Live(string DeckId, Guid SessionId);
}
