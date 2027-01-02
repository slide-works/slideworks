using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Questions;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Features.QuickPolls;
using SlideWorks.WebApi.Features.QuickPolls.Data;
using SlideWorks.WebApi.Features.Results.Contracts;

namespace SlideWorks.WebApi.Features.Results;

// The rounds of a talk's slides and quick polls that took picks or values (K4): those that are a choice in the talk's
// Forms. It checks no access. The rounds and the quick polls are one query each; only an open round reads its answers, and
// a talk has one or two of those at most. Per request.
[RegisterPerRequest(For = typeof(IPollTalkResults))]
public class PollTalkResults(AppDbContext db, PollResultsRounds results) : IPollTalkResults
{
    private const string POLL_TYPE = "poll";

    public async Task<IReadOnlyList<ResultItem>> ReadAsync(ResultTalk talk, int first, CancellationToken ct)
    {
        var opened = await db.PollRounds.AsNoTracking()
            .Where(r => r.SessionId == talk.SessionId && r.OpenedAt != null && (r.Kind == PollKind.Slide || r.Kind == PollKind.Quick))
            .ToListAsync(ct);
        // Ordered here: SQLite can't order by a DateTimeOffset.
        var rounds = opened
            .Where(r => talk.Forms.TryGetValue(r.Id, out var form) && form == PollAnswersForm.Choice)
            .OrderBy(r => r.OpenedAt)
            .ThenBy(r => r.Id)
            .ToList();
        // A quick word cloud or short text has no poll, and no round here.
        var quickPolls = await db.QuickPolls.AsNoTracking()
            .Where(q => q.SessionId == talk.SessionId && q.PollId != null)
            .ToDictionaryAsync(q => q.PollId!.Value, ct);
        var slides = talk.Slides.ToDictionary(s => s.Id);

        var items = new List<ResultItem>();
        foreach (var group in rounds.Where(r => r.Kind == PollKind.Slide).GroupBy(r => r.SlideId!.Value))
        {
            // A slide added while a running talk was read isn't among them: it shows in the next read.
            if (slides.TryGetValue(group.Key, out var slide) && await OfSlideAsync(slide, [.. group]) is { } item)
            {
                items.Add(item);
            }
        }
        foreach (var group in rounds.Where(r => r.Kind == PollKind.Quick).GroupBy(r => r.PollId))
        {
            var quick = quickPolls[group.Key];
            if (await OfQuickPollAsync(quick, slides.GetValueOrDefault(quick.AskedOnSlideId), [.. group]) is { } item)
            {
                items.Add(item);
            }
        }
        return items;
    }

    // A slide's question is there with any opened round, answered or not.
    private async Task<ResultItem?> OfSlideAsync(ResultSlide slide, IReadOnlyList<PollRound> rounds)
    {
        var read = new List<ResultRound>();
        foreach (var round in rounds)
        {
            var open = round.ClosedAt == null;
            if (open && !Fits(round, slide))
            {
                continue;
            }
            IReadOnlyList<string> texts = open ? PollReader.ContentOf(slide.Layout, slide.SlotsJson).Texts : [];
            var result = await results.OfAsync(round, slide.Layout, slide.SlotsJson, texts);
            read.Add(RoundOf(round, result, round.Final?.Question ?? slide.Question, slide));
        }
        if (read.Count == 0)
        {
            return null;
        }
        var id = slide.Id.ToString();
        var deleted = slide.Number == null;
        return new ResultItem(id, false, slide.Number, deleted ? null : id, deleted, IsEdited(slide, rounds[^1]), read);
    }

    // A quick poll is there once a round of it has an answer. What it asked is its own row's, which never changes.
    private async Task<ResultItem?> OfQuickPollAsync(QuickPoll quick, ResultSlide? askedOn, IReadOnlyList<PollRound> rounds)
    {
        var question = QuickPollOpenRounds.QuestionOf(quick.SlotsJson);
        var read = new List<ResultRound>();
        foreach (var round in rounds)
        {
            IReadOnlyList<string> texts = round.ClosedAt == null ? PollReader.ContentOf(quick.Layout, quick.SlotsJson).Texts : [];
            var result = await results.OfAsync(round, quick.Layout, quick.SlotsJson, texts);
            read.Add(RoundOf(round, result, question, null));
        }
        if (read.All(r => r.Round.Answered == 0))
        {
            return null;
        }
        var number = askedOn?.Number;
        return new ResultItem(quick.Id.ToString(), true, number ?? quick.AskedOnNumber, number == null ? null : askedOn!.Id.ToString(), false, false, read);
    }

    // Whether an open round can still be counted with its slide as it is: a running talk isn't a snapshot (K4).
    private static bool Fits(PollRound round, ResultSlide slide)
        => QuestionTypes.RunsRounds(slide.Layout) && PollReader.IsCurrent(round, PollReader.ShapeOf(slide.Layout, slide.SlotsJson));

    // Real is read from the round's row, which has it also when the answer was shown after the round closed.
    private static ResultRound RoundOf(PollRound round, PollResultsRound result, string question, ResultSlide? slide)
        => new(round.OpenedAt!.Value, new TalkRound(
            round.Id.ToString(),
            0,
            result.Type ?? POLL_TYPE,
            question,
            result.Open,
            result.Answered,
            PollRoundAnswers.Of(result, slide, round.Final?.Real)));

    // K3, for the question's newest round: whether the slide now asks something else. A deleted slide and an open round
    // never count. A slide of another layout may run no rounds, so its texts are only read when the layout is the round's.
    private static bool IsEdited(ResultSlide slide, PollRound newest)
    {
        if (slide.Number == null || newest.ClosedAt == null)
        {
            return false;
        }
        var final = newest.Final!;
        var type = final.Results == null ? POLL_TYPE : newest.Shape!.Split(':')[0];
        return slide.Layout != type
            || (final.Question is { } asked && asked != slide.Question)
            || !final.Options.SequenceEqual(PollReader.ContentOf(slide.Layout, slide.SlotsJson).Texts, StringComparer.Ordinal);
    }
}
