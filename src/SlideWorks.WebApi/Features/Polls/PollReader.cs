using System.Text.Json;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Questions;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Features.QuickPolls;
using SlideWorks.WebApi.Features.Quiz;
using SlideWorks.WebApi.Features.Slides;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Realtime.LiveState;

namespace SlideWorks.WebApi.Features.Polls;

// The presenter's view of a poll slide (V4), read from the poll's rows in the deck's live audience session. The current
// round is the session's unclosed round on the slide (draft or open), else the last round that was opened (closed), else
// none (draft). A row with ClosedAt and no OpenedAt is a discarded draft: never a closed round, but its number is used up.
// An open round's Answered and Counts come from IPollTallies; a closed round's are its Final snapshot, with the option
// texts it ran with. A question (SW-10 C5) has Ask and Results in place of counts, and a closed round of another shape is
// history: the slide is a draft of the next round (C4). Seq is taken before the first read, so a view never outranks the
// event of a change its reads did not see. Seq comes from the poll ILiveSeq scope. Per request, because it uses the database.
[RegisterPerRequest]
public class PollReader(AppDbContext db, PollRows rows, IAudienceSessions sessions, IAudienceRoster roster, IPollTallies tallies, ILiveSeq seq, TimeProvider clock, IQuizViews quizzes, IQuickPollControls quickPolls)
{
    public async Task<PollControlView?> ControlAsync(string deckId, int slide)
    {
        // Before the first read: a change that lands during the reads publishes a higher seq, so its event is not dropped.
        var stamp = await seq.NextAsync(LiveScopes.POLL);
        if (await SlideAsync(deckId, slide) is not { } found)
        {
            // A quiz has its own view; after it, a quick poll asked on the slide (SW-619 C3). Null for every other slide.
            return await quizzes.ControlAsync(deckId, slide) ?? await quickPolls.ControlAsync(deckId, slide);
        }
        var (row, settings) = found;
        var (question, options) = ContentOf(row.Layout, row.SlotsJson);
        var type = QuestionTypes.Find(row.Layout);
        var ask = AskOf(row.Layout, row.SlotsJson);
        var session = await LiveSessionAsync(deckId);
        var rounds = session == null ? [] : await RoundsAsync(row.Id, session.Value, tracked: false);
        var joined = session == null ? 0 : await roster.CountAsync(session.Value.ToString());
        var closed = rounds.Where(IsClosed).ToList();
        var summaries = closed.Select(r => new PollRoundSummary(r.Number, r.Final!.Answered, r.JoinedAtClose ?? 0)).ToList();
        var unclosed = rounds.SingleOrDefault(r => r.ClosedAt == null);

        if (unclosed is { OpenedAt: not null })
        {
            var revealed = unclosed.RevealedAt != null;
            var roomSees = PollVisibility.RoomSees(settings.Results, revealed, closed: false);
            int answered;
            IReadOnlyList<int> counts = [];
            QuestionResults? results = null;
            if (type is null)
            {
                var tally = await tallies.ReadAsync(unclosed.Id.ToString(), options.Count);
                (answered, counts) = (tally.Answered, tally.Counts);
            }
            else
            {
                var tally = await tallies.ReadQuestionAsync(unclosed.Id.ToString(), type, ask!, options.Count, withDots: roomSees);
                (answered, results) = (tally.Answered, tally.Results);
            }
            var (replies, words) = await OpenOfAsync(settings, unclosed.Id);
            return new PollControlView(
                stamp, slide, unclosed.Id.ToString(), unclosed.Number, PollPhase.Open, settings, question, options,
                answered, joined, counts, roomSees, revealed, false, summaries,
                replies, words, ask, results, type, RoundClocks.Of(unclosed.ClosesAt, unclosed.LimitMs, clock.GetUtcNow()));
        }
        if (unclosed == null && closed.Count > 0 && IsCurrent(closed[^1], row.Layout, row.SlotsJson))
        {
            var last = closed[^1];
            var final = last.Final!;
            var revealed = last.RevealedAt != null;
            var (replies, words) = await OpenOfAsync(settings, last.Id);
            return new PollControlView(
                stamp, slide, last.Id.ToString(), last.Number, PollPhase.Closed, settings, question, final.Options,
                final.Answered, last.JoinedAtClose ?? 0, final.Counts, PollVisibility.RoomSees(settings.Results, revealed, closed: true), revealed,
                last.AnswerShownAt != null, summaries, replies, words, ask,
                type is null ? null : final.Results ?? throw new InvalidOperationException($"Closed round {last.Id} of a question has no results."), type);
        }
        var number = unclosed?.Number ?? NextNumber(rounds);
        return new PollControlView(
            stamp, slide, null, number, PollPhase.Draft, settings, question, options,
            0, joined, type is null ? new int[options.Count] : [], PollVisibility.RoomSees(settings.Results, revealed: false, closed: false), false, false, summaries,
            Ask: ask, Results: type?.Count(ask!, options.Count, []), QuestionType: type);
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

    // Every poll round of the slide in the session, discarded drafts included, by number. A quiz's rounds are never one.
    public async Task<IReadOnlyList<PollRound>> RoundsAsync(Guid slideId, Guid sessionId, bool tracked)
    {
        var query = db.PollRounds.Where(r => r.SlideId == slideId && r.SessionId == sessionId && r.Kind == PollKind.Slide);
        return await (tracked ? query : query.AsNoTracking()).OrderBy(r => r.Number).ToListAsync();
    }

    // The same rounds without their Finals, for a guest's reads.
    public async Task<IReadOnlyList<RoundState>> RoundStatesAsync(Guid slideId, Guid sessionId)
        => await db.PollRounds.AsNoTracking().Where(r => r.SlideId == slideId && r.SessionId == sessionId && r.Kind == PollKind.Slide)
            .OrderBy(r => r.Number).Select(RoundState.Columns).ToListAsync();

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

    // What a question needs answered (SW-10 C5), with the labels of these slots, or null on a poll.
    public static QuestionAsk? AskOf(string layout, string slotsJson)
    {
        if (QuestionTypes.Find(layout) is not { } type)
        {
            return null;
        }
        using var slots = JsonDocument.Parse(slotsJson);
        return type.Ask(slots.RootElement);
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

    // Whether the round is still the slide's (SW-10 C4): it has the slide's shape, and, closed on a question, none of its
    // texts has moved to another position, or its results would stand beside other texts. A closed round that isn't current
    // is history. A poll's is, unless the slide was a question when the round ran: a poll's options may move.
    public static bool IsCurrent(PollRound round, string layout, string slotsJson)
        => IsCurrent(round.Shape, round.Final?.Options, layout, slotsJson);

    // The same, for who has not loaded the round: the shape it opened with and the texts it closed with, null while open.
    public static bool IsCurrent(string? shape, IReadOnlyList<string>? ranWith, string layout, string slotsJson)
        => string.Equals(shape, ShapeOf(layout, slotsJson), StringComparison.Ordinal)
            && (ranWith is null || TextsStandWhereTheyDid(ranWith, layout, slotsJson));

    // The shape's part of that rule; for a poll both shapes are null.
    public static bool IsCurrent(PollRound round, string? shape) => string.Equals(round.Shape, shape, StringComparison.Ordinal);

    // The texts' part of that rule, for a closed round that ran with these.
    private static bool TextsStandWhereTheyDid(IReadOnlyList<string> ranWith, string layout, string slotsJson)
        => QuestionTypes.Find(layout) is null || TextPlaces.FirstMoved(ranWith, ContentOf(layout, slotsJson).Texts) is null;
}
