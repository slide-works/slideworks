using System.Text.Json;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Questions;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Features.Slides;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Realtime.LiveState;

namespace SlideWorks.WebApi.Features.Polls;

// The presenter's view of a poll slide (V4), read from the poll's rows in the deck's live audience session. The current
// round is the session's unclosed round on the slide (draft or open), else the last round that was opened (closed), else
// none (draft). A row with ClosedAt and no OpenedAt is a discarded draft: never a closed round, but its number is used up.
// An open round's Answered and Counts come from IPollTallies; a closed round's are its Final snapshot, with the option
// texts it ran with. Seq comes from the poll ILiveSeq scope. Per request, because it uses the database.
[RegisterPerRequest]
public class PollReader(AppDbContext db, PollRows rows, IAudienceSessions sessions, IAudienceRoster roster, IPollTallies tallies, ILiveSeq seq)
{
    public async Task<PollControlView?> ControlAsync(string deckId, int slide)
    {
        if (await SlideAsync(deckId, slide) is not { } found)
        {
            return null;
        }
        var (row, settings) = found;
        var (question, options) = ContentOf(row.Layout, row.SlotsJson);
        var session = await LiveSessionAsync(deckId);
        var rounds = session == null ? [] : await RoundsAsync(row.Id, session.Value, tracked: false);
        var joined = session == null ? 0 : await roster.CountAsync(session.Value.ToString());
        var closed = rounds.Where(IsClosed).ToList();
        var summaries = closed.Select(r => new PollRoundSummary(r.Number, r.Final!.Answered, r.JoinedAtClose ?? 0)).ToList();
        var unclosed = rounds.SingleOrDefault(r => r.ClosedAt == null);

        if (unclosed is { OpenedAt: not null })
        {
            var tally = await tallies.ReadAsync(unclosed.Id.ToString(), options.Count);
            var revealed = unclosed.RevealedAt != null;
            var (replies, words) = await OpenOfAsync(settings, unclosed.Id);
            return new PollControlView(
                await seq.NextAsync(LiveScopes.POLL), slide, unclosed.Id.ToString(), unclosed.Number, PollPhase.Open, settings, question, options,
                tally.Answered, joined, tally.Counts, PollVisibility.RoomSees(settings.Results, revealed, closed: false), revealed, false, summaries,
                replies, words);
        }
        if (unclosed == null && closed.Count > 0)
        {
            var last = closed[^1];
            var final = last.Final!;
            var revealed = last.RevealedAt != null;
            var (replies, words) = await OpenOfAsync(settings, last.Id);
            return new PollControlView(
                await seq.NextAsync(LiveScopes.POLL), slide, last.Id.ToString(), last.Number, PollPhase.Closed, settings, question, final.Options,
                final.Answered, last.JoinedAtClose ?? 0, final.Counts, PollVisibility.RoomSees(settings.Results, revealed, closed: true), revealed,
                last.AnswerShownAt != null, summaries, replies, words);
        }
        var number = unclosed?.Number ?? NextNumber(rounds);
        return new PollControlView(
            await seq.NextAsync(LiveScopes.POLL), slide, null, number, PollPhase.Draft, settings, question, options,
            0, joined, new int[options.Count], PollVisibility.RoomSees(settings.Results, revealed: false, closed: false), false, false, summaries);
    }

    // The deck's live slide at a 1-based number that runs rounds (a poll or a question), with its settings, or null when
    // it is neither.
    public async Task<(Slide Slide, PollSettings Settings)?> SlideAsync(string deckId, int slide)
    {
        var row = await db.Slides.AsNoTracking().SingleOrDefaultAsync(s => s.DeckId == deckId && s.DeletedAt == null && s.Position == slide - 1);
        if (row is null || !QuestionTypes.RunsRounds(row.Layout))
        {
            return null;
        }
        var settings = await rows.SettingsAsync(row.Id) ?? throw new InvalidOperationException($"Poll slide {row.Id} has no settings row.");
        return (row, settings);
    }

    // The deck's open audience session, or null when it isn't live. The phase rule is IAudienceSessions'.
    public async Task<Guid?> LiveSessionAsync(string deckId)
        => await sessions.ForDeckAsync(deckId) is { Phase: AudiencePhase.Live, SessionId: { } id } ? Guid.Parse(id) : null;

    // Every round of the slide in the session, discarded drafts included, by number.
    public async Task<IReadOnlyList<PollRound>> RoundsAsync(Guid slideId, Guid sessionId, bool tracked)
    {
        var query = db.PollRounds.Where(r => r.SlideId == slideId && r.SessionId == sessionId);
        return await (tracked ? query : query.AsNoTracking()).OrderBy(r => r.Number).ToListAsync();
    }

    // A round that was opened and then closed, as opposed to a draft that was discarded.
    public static bool IsClosed(PollRound round) => round.OpenedAt != null && round.ClosedAt != null;

    // The number the slide's next round gets: one more than the highest, discarded drafts included, so theirs stay used up.
    public static int NextNumber(IReadOnlyList<PollRound> rounds) => rounds.Count == 0 ? 1 : rounds.Max(r => r.Number) + 1;

    // The free replies on an open question, in the order they arrived, and the word cloud when the question is one.
    // Null on a choice poll, so the control view leaves them off.
    private async Task<(IReadOnlyList<string>? Replies, IReadOnlyList<PollWord>? Words)> OpenOfAsync(PollSettings settings, Guid roundId)
    {
        if (settings.Answers == PollAnswersForm.Choice)
        {
            return (null, null);
        }

        var texts = await db.PollAnswers.AsNoTracking()
            .Where(a => a.RoundId == roundId && a.Text != null)
            .OrderBy(a => a.UpdatedAt)
            .Select(a => a.Text!)
            .ToListAsync();
        return (OpenAnswers.Replies(texts), settings.Answers == PollAnswersForm.Cloud ? OpenAnswers.Words(texts) : null);
    }

    // The question and the texts of a slide that runs rounds, by position: a poll's options, or what its type calls them.
    public static (string Question, IReadOnlyList<string> Texts) ContentOf(string layout, string slotsJson)
    {
        using var slots = JsonDocument.Parse(slotsJson);
        var root = slots.RootElement;
        var question = root.GetProperty("question").GetString() ?? "";
        if (QuestionTypes.Find(layout) is { } type)
        {
            return (question, type.Texts(root));
        }
        return layout == PollRows.LAYOUT
            ? (question, root.GetProperty("options").EnumerateArray().Select(o => o.GetString() ?? "").ToList())
            : throw new ArgumentException($"The {layout} layout runs no rounds.", nameof(layout));
    }

    // The shape a round of this slide opens with (SW-10 C4), or null on a poll.
    public static string? ShapeOf(string layout, string slotsJson)
    {
        if (QuestionTypes.Find(layout) is not { } type)
        {
            return null;
        }
        using var slots = JsonDocument.Parse(slotsJson);
        return type.Shape(slots.RootElement);
    }

    // Whether the round still fits the slide's shape. A closed round that doesn't is history (SW-10 C4); for a poll both
    // shapes are null.
    public static bool IsCurrent(PollRound round, string? shape) => string.Equals(round.Shape, shape, StringComparison.Ordinal);
}
