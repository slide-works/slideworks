using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Polls;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Features.Results.Contracts;

namespace SlideWorks.WebApi.Features.Results;

// The rounds of a talk's slide polls that took typed answers (SW-12 K3), told by the form each round had and not by what
// its slide takes now. Nothing of a poll's answer can be hidden. One item for each slide; two queries, however many rounds
// and answers, and a tally for each open round. Per request, because it uses the database.
[RegisterPerRequest]
public class TypedPollRounds(AppDbContext db, IPollTallies tallies)
{
    private const string POLL = "poll";

    public async Task<IReadOnlyList<ResultItem>> ReadAsync(ResultTalk talk, int first, CancellationToken ct)
    {
        var typedIds = talk.Forms.Where(f => f.Value != PollAnswersForm.Choice).Select(f => f.Key).ToList();
        var rounds = await db.PollRounds.AsNoTracking()
            .Where(r => typedIds.Contains(r.Id) && r.Kind == PollKind.Slide)
            .ToListAsync(ct);
        // A typed answer's number is its place by UpdatedAt, then guest id (K4). The database orders, so the id never
        // leaves the query.
        var answers = (await db.PollAnswers.AsNoTracking()
                .Where(a => typedIds.Contains(a.RoundId) && a.Text != null)
                .OrderBy(a => a.UpdatedAt)
                .ThenBy(a => a.GuestId)
                .Select(a => new { a.RoundId, Text = a.Text! })
                .ToListAsync(ct))
            .ToLookup(a => a.RoundId, a => a.Text);
        var slides = talk.Slides.ToDictionary(s => s.Id);

        // A running talk is not a snapshot: a round on a slide added since the slides were read shows in the next read.
        var items = new List<ResultItem>();
        foreach (var slideRounds in rounds.Where(r => slides.ContainsKey(r.SlideId!.Value)).GroupBy(r => r.SlideId!.Value))
        {
            var slide = slides[slideRounds.Key];
            // A running talk is not a snapshot: an open round its slide has moved on from shows again once it is closed.
            var ran = slideRounds
                .Where(r => r.ClosedAt != null || PollReader.IsCurrent(r, slide.Layout, slide.SlotsJson))
                .OrderBy(r => r.OpenedAt)
                .ThenBy(r => r.Id)
                .ToList();
            if (ran.Count == 0)
            {
                continue;
            }
            var read = new List<ResultRound>();
            foreach (var round in ran)
            {
                // An open round's number is the presenter's, which also counts the picks it took before its form changed.
                var answered = round.ClosedAt == null
                    ? (await tallies.ReadAsync(round.Id.ToString(), 0)).Answered
                    : round.Final!.Answered;
                read.Add(RoundOf(round, slide, talk.Forms[round.Id], answered, [.. answers[round.Id]], first));
            }
            var deleted = slide.Number == null;
            var id = slide.Id.ToString();
            items.Add(new ResultItem(id, false, slide.Number, deleted ? null : id, deleted, !deleted && Edited(ran[^1], slide), read));
        }
        return items;
    }

    // Whether the slide has moved on from the round as it closed: another layout, other options, or a reworded question
    // when the round kept one. An open round isn't edited.
    private static bool Edited(PollRound newest, ResultSlide slide)
    {
        if (newest.ClosedAt == null)
        {
            return false;
        }
        var final = newest.Final!;
        return slide.Layout != PollRows.LAYOUT
            || (final.Question is { } kept && kept != slide.Question)
            || !final.Options.SequenceEqual(PollReader.ContentOf(slide.Layout, slide.SlotsJson).Texts);
    }

    private static ResultRound RoundOf(PollRound round, ResultSlide slide, PollAnswersForm form, int answered, IReadOnlyList<string> texts, int first)
    {
        return new ResultRound(
            round.OpenedAt!.Value,
            new TalkRound(
                round.Id.ToString(),
                0,
                POLL,
                round.Final?.Question ?? slide.Question,
                round.ClosedAt == null,
                answered,
                form == PollAnswersForm.Cloud ? WordsOf(texts) : TextsOf(texts, first)));
    }

    // The words as on the slide, at most 40.
    private static RoundAnswers.WordList WordsOf(IReadOnlyList<string> texts)
    {
        var words = OpenAnswers.Words(texts);
        return new RoundAnswers.WordList(words, words.Count, 0);
    }

    private static RoundAnswers.Texts TextsOf(IReadOnlyList<string> texts, int first)
        => new([.. texts.Take(first).Select((text, index) => new TalkAnswer(index + 1, text))], texts.Count, 0);
}
