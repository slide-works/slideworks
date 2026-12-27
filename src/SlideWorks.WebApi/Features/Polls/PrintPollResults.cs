using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Questions;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Features.Render.Print;

namespace SlideWorks.WebApi.Features.Polls;

// The poll results of one session for the print view (P1 polls): for each live slide that runs rounds (a poll or a
// question), its newest opened round in the session, a draft or discarded one never counted. A closed round's counts or
// results are its Final snapshot, an open one's the live tally, as the presenter's view reads them. A round of another
// shape than the slide's, or a closed one whose snapshot texts or order differ from the slide's, is left out, so no bar is
// mislabelled. A question's results are there whatever the room may see. Replies and words are what PollControlView holds
// for the round: empty on a choice poll. A correct option and a guess's real number are there only once the round shows
// them. Totals only: the answer rows are read for their text or values, never for who
// wrote them. Per request.
[RegisterPerRequest(For = typeof(IPrintPollResults))]
public class PrintPollResults(AppDbContext db, IPollTallies tallies) : IPrintPollResults
{
    public async Task<IReadOnlyList<PrintPoll>> ReadAsync(string deckId, Guid sessionId, CancellationToken ct)
    {
        var live = await db.Slides.AsNoTracking()
            .Where(s => s.DeckId == deckId && s.DeletedAt == null)
            .OrderBy(s => s.Position)
            .Select(s => new { s.Id, s.Position, s.Layout, s.SlotsJson })
            .ToListAsync(ct);
        var slides = live.Where(s => QuestionTypes.RunsRounds(s.Layout)).ToList();
        var slideIds = slides.Select(s => s.Id).ToList();
        var settings = await db.Polls.AsNoTracking()
            .Where(p => p.SlideId != null && slideIds.Contains(p.SlideId.Value))
            .ToDictionaryAsync(p => p.SlideId!.Value, p => p.ToSettings(), ct);
        var opened = await db.PollRounds.AsNoTracking()
            .Where(r => r.SessionId == sessionId && r.Kind == PollKind.Slide && r.SlideId != null && slideIds.Contains(r.SlideId.Value) && r.OpenedAt != null)
            .ToListAsync(ct);

        var printed = new List<PrintPoll>();
        foreach (var slide in slides)
        {
            var newest = opened.Where(r => r.SlideId == slide.Id).MaxBy(r => r.Number);
            if (newest == null)
            {
                continue;
            }
            // As PollReader.SlideAsync: a poll slide always has its settings row.
            var poll = settings.GetValueOrDefault(slide.Id) ?? throw new InvalidOperationException($"Poll slide {slide.Id} has no settings row.");
            if (await PrintAsync(slide.Position + 1, newest, poll, slide.Layout, slide.SlotsJson, ct) is { } result)
            {
                printed.Add(result);
            }
        }
        return printed;
    }

    private async Task<PrintPoll?> PrintAsync(int slide, PollRound round, PollSettings settings, string layout, string slotsJson, CancellationToken ct)
    {
        if (!PollReader.IsCurrent(round, layout, slotsJson))
        {
            return null;
        }
        var (_, options) = PollReader.ContentOf(layout, slotsJson);
        var type = QuestionTypes.Find(layout);
        var ask = PollReader.AskOf(layout, slotsJson);
        var closed = round.ClosedAt != null;
        int answered;
        IReadOnlyList<int> counts = [];
        QuestionResults? results = null;
        if (closed)
        {
            var final = round.Final!;
            if (!final.Options.SequenceEqual(options))
            {
                return null;
            }
            (answered, counts, results) = (final.Answered, final.Counts, final.Results);
            if (type != null && results == null)
            {
                throw new InvalidOperationException($"Closed round {round.Id} of a question has no results.");
            }
        }
        else if (type != null)
        {
            var tally = await tallies.ReadQuestionAsync(round.Id.ToString(), type, ask!, options.Count, withDots: true);
            (answered, results) = (tally.Answered, tally.Results);
        }
        else
        {
            var tally = await tallies.ReadAsync(round.Id.ToString(), options.Count);
            (answered, counts) = (tally.Answered, tally.Counts);
        }

        var answerShown = closed && round.AnswerShownAt != null;
        var (replies, words) = await OpenOfAsync(settings.Answers, round.Id, ct);
        return new PrintPoll(
            slide, closed ? PollPhase.Closed : PollPhase.Open, round.Number, answered, counts, answerShown,
            answerShown ? settings.Correct : null, settings.Pick, settings.Max, settings.Answers, replies, words, ask, results,
            answerShown ? settings.Answer : null);
    }

    // PollReader.OpenOfAsync's rule: the replies in arrival order and, on a cloud, its words; nothing on a choice poll.
    private async Task<(IReadOnlyList<string> Replies, IReadOnlyList<PollWord> Words)> OpenOfAsync(PollAnswersForm form, Guid roundId, CancellationToken ct)
    {
        if (form == PollAnswersForm.Choice)
        {
            return ([], []);
        }
        var texts = await db.PollAnswers.AsNoTracking()
            .Where(a => a.RoundId == roundId && a.Text != null)
            .OrderBy(a => a.UpdatedAt)
            .Select(a => a.Text!)
            .ToListAsync(ct);
        return (OpenAnswers.Replies(texts), form == PollAnswersForm.Cloud ? OpenAnswers.Words(texts) : []);
    }
}
