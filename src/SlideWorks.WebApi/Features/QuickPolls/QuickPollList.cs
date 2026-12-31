using System.Globalization;
using System.Text.Json;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Polls.Questions;
using SlideWorks.Core.Polls.Quick;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.OpenResponses;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Features.QuickPolls.Contracts;
using SlideWorks.WebApi.Features.QuickPolls.Data;
using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Features.QuickPolls;

// The quick polls of the deck's last talk, and each as one line of that list (C9). It checks no access: the caller does.
// Every read is untracked. Per request.
[RegisterPerRequest]
public class QuickPollTalks(AppDbContext db, QuickPollViews views, QuickPollOpenRounds openRounds, IDisplayDates dates)
{
    // The kept quick polls of the deck's last ended talk, in the order they were asked. Empty when that talk has none,
    // whatever earlier talks had.
    public async Task<QuickPollList> LastAsync(string deckId)
    {
        // Ordered here: SQLite can't order by a DateTimeOffset.
        var talks = await db.AudienceSessions.AsNoTracking()
            .Where(s => s.DeckId == deckId && s.EndedAt != null)
            .Select(s => new { s.Id, s.StartedAt, s.EndedAt })
            .ToListAsync();
        if (talks.MaxBy(s => s.EndedAt) is not { } last)
        {
            return Empty();
        }
        var asked = await db.QuickPolls.AsNoTracking().Where(q => q.DeckId == deckId && q.SessionId == last.Id).ToListAsync();
        var items = new List<QuickPollItem>();
        foreach (var quick in asked.OrderBy(q => q.StartedAt))
        {
            if (await ItemAsync(quick) is { } item)
            {
                items.Add(item);
            }
        }
        if (items.Count == 0)
        {
            return Empty();
        }
        var joined = await db.AudienceJoins.CountAsync(j => j.SessionId == last.Id);
        return new QuickPollList(dates.Format(last.StartedAt), joined, items);
    }

    // Null when the quick poll isn't kept (C1). The answers and the summary are those of its last round that has any.
    public async Task<QuickPollItem?> ItemAsync(QuickPoll quick)
    {
        var result = quick.Preset is QuickPreset.Cloud or QuickPreset.Text
            ? await OpenResultAsync(quick)
            : await PollResultAsync(quick);
        if (result is not var (answered, summary))
        {
            return null;
        }
        var saved = await views.SavedAsync(quick);
        int? savedSlide = saved == QuickSaved.Slide
            ? await db.Slides.Where(s => s.Id == quick.SavedSlideId).Select(s => s.Position + 1).SingleAsync()
            : null;
        return new QuickPollItem(
            quick.Id.ToString(),
            quick.Preset,
            QuickPollOpenRounds.QuestionOf(quick.SlotsJson),
            await views.SlideNumberAsync(quick) ?? quick.AskedOnNumber,
            answered,
            summary,
            saved,
            savedSlide);
    }

    private async Task<(int Answered, string Summary)?> PollResultAsync(QuickPoll quick)
    {
        var rounds = await db.PollRounds.AsNoTracking()
            .Where(r => r.PollId == quick.PollId && r.ClosedAt != null)
            .ToListAsync();
        return rounds.Where(r => r.Final is { Answered: > 0 }).MaxBy(r => r.Number)?.Final is { } final
            ? (final.Answered, Summary(quick.SlotsJson, final))
            : null;
    }

    // A word cloud or short text (C11): kept by one stored entry, hidden or not, and counted without the hidden ones. The
    // words are the different words of the cloud, as the slide draws them, not every word sent.
    private async Task<(int Answered, string Summary)?> OpenResultAsync(QuickPoll quick)
    {
        var rounds = await openRounds.ReadAsync([quick.Id]);
        if (rounds[quick.Id].LastOrDefault(r => r.Round.ClosedAt != null && r.Entries.Count > 0) is not { } last)
        {
            return null;
        }
        var answered = WordCloudCounts.GuestsOf(last.Entries);
        var summary = quick.Preset == QuickPreset.Cloud
            ? Counted(WordCloudCounts.WordsOf(last.Entries).Count(w => !w.Hidden), "word")
            : Counted(last.Entries.Count(e => e.Position == 0 && e.HiddenAt == null), "answer");
        return (answered, summary);
    }

    private static string Counted(int count, string one)
        => string.Create(CultureInfo.InvariantCulture, $"{count} {one}{(count == 1 ? "" : "s")}");

    // A round's result in a few words: "Yes 68%" (the answer most picked, the first of level ones), "3.6 of 5" or
    // "Middle 38". final is of a round somebody answered.
    public static string Summary(string slotsJson, PollFinal final)
    {
        switch (final.Results)
        {
            case QuestionResults.Guess guess:
                return string.Create(CultureInfo.InvariantCulture, $"Middle {guess.Middle:N0}");
            case QuestionResults.Scales scales:
                using (var slots = JsonDocument.Parse(slotsJson))
                {
                    var max = slots.RootElement.GetProperty("max").GetInt32();
                    return string.Create(CultureInfo.InvariantCulture, $"{scales.Rows[0].Average:0.0} of {max}");
                }
            default:
                var most = final.Counts.Max();
                var top = final.Options[final.Counts.ToList().IndexOf(most)];
                // In doubles, as the big screen rounds: 23 of 40 is 57% there.
                var percent = (int)Math.Floor(((double)most / final.Answered * 100) + 0.5);
                return string.Create(CultureInfo.InvariantCulture, $"{top} {percent}%");
        }
    }

    private static QuickPollList Empty() => new(null, 0, []);
}
