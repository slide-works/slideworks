using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.OpenResponses;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Slides.Layouts;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.OpenResponses;
using SlideWorks.WebApi.Features.OpenResponses.Data;
using SlideWorks.WebApi.Features.QuickPolls;
using SlideWorks.WebApi.Features.QuickPolls.Data;
using SlideWorks.WebApi.Features.Results.Contracts;

namespace SlideWorks.WebApi.Features.Results;

// Everything typed in a talk (SW-12 K4): every opened round of its word clouds and open texts, a slide's and a quick
// poll's, and the typed rounds of its polls, one item for each question. Words, counts and answer numbers follow the big
// screen's rules (WordCloudCounts, OpenTextWall), and what the presenter hid is only counted. Three queries of its own,
// however many rounds and entries. Per request, because it uses the database.
[RegisterPerRequest(For = typeof(IOpenTalkResults))]
public class OpenTalkResults(AppDbContext db, TypedPollRounds typed) : IOpenTalkResults
{
    private const string WORD_CLOUD = "wordCloud";
    private const string OPEN_TEXT = "openText";

    public async Task<IReadOnlyList<ResultItem>> ReadAsync(ResultTalk talk, int first, CancellationToken ct)
    {
        var rounds = await (
            from response in db.OpenResponses.AsNoTracking()
            join round in db.OpenRounds.AsNoTracking() on response.Id equals round.OpenResponseId
            where response.DeckId == talk.DeckId && round.SessionId == talk.SessionId && round.OpenedAt != null
            select new OpenedRound(response.SlideId, response.QuickPollId, response.Kind, round)).ToListAsync(ct);
        var roundIds = rounds.Select(r => r.Round.Id).ToList();
        var entries = (await db.OpenEntries.AsNoTracking().Where(e => roundIds.Contains(e.RoundId)).ToListAsync(ct))
            .ToLookup(e => e.RoundId);
        var quickPolls = await db.QuickPolls.AsNoTracking()
            .Where(q => q.DeckId == talk.DeckId && q.SessionId == talk.SessionId)
            .ToDictionaryAsync(q => q.Id, ct);
        var slides = talk.Slides.ToDictionary(s => s.Id);

        // A running talk is not a snapshot: a slide's round added since the slides were read shows in the next read.
        var items = new List<ResultItem>();
        foreach (var slideRounds in rounds.Where(r => r.SlideId is { } id && slides.ContainsKey(id)).GroupBy(r => r.SlideId!.Value))
        {
            items.Add(SlideItem(slides[slideRounds.Key], [.. slideRounds], entries, first));
        }
        // A quick poll nobody answered isn't listed, hidden answers or not.
        var answeredQuickPolls = rounds.Where(r => r.QuickPollId != null).GroupBy(r => r.QuickPollId!.Value)
            .Where(asked => asked.Any(r => entries[r.Round.Id].Any()));
        items.AddRange(answeredQuickPolls.Select(asked => QuickItem(quickPolls[asked.Key], [.. asked], slides, entries, first)));
        items.AddRange(await typed.ReadAsync(talk, first, ct));
        return [.. items.GroupBy(i => i.Id, StringComparer.Ordinal).Select(Joined)];
    }

    private static ResultItem SlideItem(ResultSlide slide, IReadOnlyList<OpenedRound> rounds, ILookup<Guid, OpenEntry> entries, int first)
    {
        var newest = rounds.OrderBy(r => r.Round.OpenedAt).ThenBy(r => r.Round.Id).Last();
        var read = rounds
            .Select(r => RoundOf(r, r.Round.Question ?? slide.Question, quick: false, [.. entries[r.Round.Id]], first))
            .ToList();
        var deleted = slide.Number == null;
        var id = slide.Id.ToString();
        return new ResultItem(id, false, slide.Number, deleted ? null : id, deleted, !deleted && Edited(newest, slide), read);
    }

    private static ResultItem QuickItem(
        QuickPoll quick,
        IReadOnlyList<OpenedRound> rounds,
        IReadOnlyDictionary<Guid, ResultSlide> slides,
        ILookup<Guid, OpenEntry> entries,
        int first)
    {
        var question = QuickPollOpenRounds.QuestionOf(quick.SlotsJson);
        var read = rounds.Select(r => RoundOf(r, question, quick: true, [.. entries[r.Round.Id]], first)).ToList();
        // A quick poll is never a deleted question: with its slide gone, or added since the slides were read, it has the
        // number it was asked on and no picture.
        var asked = slides.GetValueOrDefault(quick.AskedOnSlideId);
        var slideId = asked?.Number == null ? null : asked.Id.ToString();
        return new ResultItem(quick.Id.ToString(), true, asked?.Number ?? quick.AskedOnNumber, slideId, false, false, read);
    }

    // Whether the slide has moved on from its newest round: reworded, or no longer the layout that ran it. An open round
    // isn't edited, and a round that kept no question can't tell.
    private static bool Edited(OpenedRound newest, ResultSlide slide)
    {
        if (newest.Round.ClosedAt == null)
        {
            return false;
        }
        var layout = newest.Kind == OpenResponseKind.WordCloud ? WordCloudLayout.Definition.Name : OpenTextLayout.Definition.Name;
        return slide.Layout != layout || (newest.Round.Question is { } kept && kept != slide.Question);
    }

    private static ResultRound RoundOf(OpenedRound opened, string question, bool quick, IReadOnlyList<OpenEntry> entries, int first)
    {
        var round = opened.Round;
        var cloud = opened.Kind == OpenResponseKind.WordCloud;
        // As the app shows it: an open-text slide's wall counts every guest who sent one, a cloud and a quick short text
        // only those with something not hidden.
        var answered = cloud || quick ? WordCloudCounts.GuestsOf(entries) : entries.Count(e => e.Position == 0);
        RoundAnswers answers = cloud ? WordsOf(entries) : TextsOf(round.Id, entries, first);
        return new ResultRound(
            round.OpenedAt!.Value,
            new TalkRound(round.Id.ToString(), 0, cloud ? WORD_CLOUD : OPEN_TEXT, question, round.ClosedAt == null, answered, answers));
    }

    private static RoundAnswers.WordList WordsOf(IReadOnlyList<OpenEntry> entries)
    {
        var words = WordCloudCounts.WordsOf(entries);
        var shown = words.Where(w => !w.Hidden).Select(w => new PollWord(w.Text, w.Count)).ToList();
        return new RoundAnswers.WordList(shown, shown.Count, words.Count - shown.Count);
    }

    // The wall's own query over the entries already read: the pages that carry on from these answers run it in the database,
    // and an arrival is a number, which orders the same in both.
    private static RoundAnswers.Texts TextsOf(Guid roundId, IReadOnlyList<OpenEntry> entries, int first)
    {
        var wall = OpenTextWall.Number(OpenTextWall.InArrivalOrder(entries.AsQueryable(), roundId).AsEnumerable().Select(e => (e.Text, e.HiddenAt != null)));
        var shown = wall.Where(a => !a.Hidden).ToList();
        return new RoundAnswers.Texts([.. shown.Take(first).Select(a => new TalkAnswer(a.Number, a.Text))], shown.Count, wall.Count - shown.Count);
    }

    // One question from what was read of it: its rounds oldest first, and Edited as its newest round has it.
    private static ResultItem Joined(IEnumerable<ResultItem> parts)
    {
        var newestLast = parts.OrderBy(p => p.Rounds.Max(r => r.OpenedAt)).ToList();
        IReadOnlyList<ResultRound> rounds = [.. newestLast.SelectMany(p => p.Rounds).OrderBy(r => r.OpenedAt).ThenBy(r => r.Round.Id, StringComparer.Ordinal)];
        return newestLast[^1] with { Rounds = rounds };
    }

    private sealed record OpenedRound(Guid? SlideId, Guid? QuickPollId, OpenResponseKind Kind, OpenRound Round);
}
