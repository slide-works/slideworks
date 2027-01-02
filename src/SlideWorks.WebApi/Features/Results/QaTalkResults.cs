using System.Text.Json;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Qa;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Features.Qa;
using SlideWorks.WebApi.Features.Qa.Data;
using SlideWorks.WebApi.Features.Results.Contracts;

namespace SlideWorks.WebApi.Features.Results;

// The talk's Q&A (SW-12 K2, K4): one item with a round for each Q&A round of the session. Questions count by
// QuestionStatuses.Of: open and answered ones are listed, most votes first, then the lower number; hidden ones, waiting or
// not, are only counted; waiting and withdrawn ones are neither. The text is the speaker's-language translation when
// stored, else the original. A closed round's votes are its Final's, an open one's are the tally's. Only the position,
// state, language and text of a question are read: no guest id or name. It checks no access. Per request.
[RegisterPerRequest(For = typeof(IQaTalkResults))]
public class QaTalkResults(AppDbContext db, IPollTallies tallies, ISpeakerLanguage speakerLanguage) : IQaTalkResults
{
    private const string QA = "qa";
    private const string QA_LAYOUT = "qa";
    private const string DEFAULT_TITLE = "Questions from the room";

    public async Task<IReadOnlyList<ResultItem>> ReadAsync(ResultTalk talk, int first, CancellationToken ct)
    {
        var opened = await db.PollRounds.AsNoTracking()
            .Where(r => r.SessionId == talk.SessionId && r.Kind == PollKind.Qa && r.OpenedAt != null)
            .ToListAsync(ct);
        if (opened.Count == 0)
        {
            return [];
        }

        var ids = opened.Select(r => r.Id).ToList();
        var questions = (await db.Questions.AsNoTracking()
                .Where(q => ids.Contains(q.RoundId) && q.WithdrawnAt == null)
                .Select(q => new AskedRow(q.RoundId, q.Position, q.State, q.Language, q.HiddenAt != null))
                .ToListAsync(ct))
            .ToLookup(q => q.RoundId);
        var texts = (await db.PollOptions.AsNoTracking().Where(o => ids.Contains(o.RoundId)).ToListAsync(ct))
            .ToDictionary(o => (o.RoundId, o.Position), o => o.Text);
        var speaker = await speakerLanguage.ForDeckAsync(talk.DeckId, ct);
        var translated = await db.QuestionTranslations.AsNoTracking()
            .Where(t => ids.Contains(t.RoundId) && t.Language == speaker && t.Outcome == QuestionTranslationOutcome.Translated)
            .ToDictionaryAsync(t => (t.RoundId, t.Position), t => t.Text, ct);

        // The deck's first qa slide that is still there, if any.
        var slide = talk.Slides.Where(s => s.Layout == QA_LAYOUT && s.Number != null).MinBy(s => s.Number);
        var title = TitleOf(slide);

        var rounds = new List<ResultRound>();
        var listed = false;
        // Ordered here: SQLite can't order by a DateTimeOffset.
        foreach (var round in opened.OrderBy(r => r.OpenedAt).ThenBy(r => r.Id))
        {
            var votes = await VotesAsync(round, texts.Keys.Count(key => key.RoundId == round.Id));
            var counted = new List<(int Number, RoundAnswers.AskedItem Item)>();
            var hidden = 0;
            foreach (var question in questions[round.Id])
            {
                var status = QuestionStatuses.Of(question.State, question.Hidden);
                if (status == QuestionStatus.Hidden)
                {
                    hidden++;
                }
                else if (status is QuestionStatus.Open or QuestionStatus.Answered)
                {
                    var key = (question.RoundId, question.Position);
                    var text = question.Language != speaker && translated.GetValueOrDefault(key) is { } translation ? translation : texts[key];
                    counted.Add((question.Position + 1, new RoundAnswers.AskedItem(text, votes[question.Position], status == QuestionStatus.Answered)));
                }
            }

            var items = counted.OrderByDescending(q => q.Item.Votes).ThenBy(q => q.Number).Take(first).Select(q => q.Item).ToList();
            listed |= counted.Count > 0 || hidden > 0;
            rounds.Add(new ResultRound(round.OpenedAt!.Value, new TalkRound(
                round.Id.ToString(),
                0,
                QA,
                title,
                round.ClosedAt == null,
                counted.Count,
                new RoundAnswers.Asked(items, counted.Count, hidden))));
        }

        var slideId = slide?.Id.ToString();
        return listed ? [new ResultItem(QA, false, slide?.Number, slideId, false, false, rounds)] : [];
    }

    private async Task<IReadOnlyList<int>> VotesAsync(PollRound round, int questions)
        => round.ClosedAt == null
            ? (await tallies.ReadAsync(round.Id.ToString(), questions)).Counts
            : round.Final!.Counts;

    private static string TitleOf(ResultSlide? slide)
    {
        if (slide == null)
        {
            return DEFAULT_TITLE;
        }

        using var slots = JsonDocument.Parse(slide.SlotsJson);
        return slots.RootElement.TryGetProperty("title", out var title) && title.GetString() is { Length: > 0 } written
            ? written
            : DEFAULT_TITLE;
    }

    private sealed record AskedRow(Guid RoundId, int Position, QuestionState State, string Language, bool Hidden);
}
