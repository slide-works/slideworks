using Agoda.IoC.Core;
using SlideWorks.WebApi.Features.Results.Contracts;
using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Features.Results;

// A talk as the page shows it (K4, K5): how long it ran and how many of those who joined answered. It marks the read of an
// ended talk (K6), judged by the EndedAt that was read, so a talk that ends during the read isn't marked. It checks no
// access. Per request.
[RegisterPerRequest(For = typeof(ITalkViews))]
public class TalkViews(ITalkResults results, ITalkReads reads, IDisplayDates dates, TimeProvider clock) : ITalkViews
{
    private const int FIRST = 5;
    private const string QUIZ = "quiz";
    private const string QA = "qa";

    public async Task<TalkView> ReadAsync(string deckId, Guid talk, CancellationToken ct)
    {
        var read = await results.ReadAsync(deckId, talk, FIRST, ct);
        var view = new TalkView(
            read.Id,
            dates.Format(read.StartedAt),
            read.EndedAt == null,
            read.Joined,
            Minutes((read.EndedAt ?? clock.GetUtcNow()) - read.StartedAt),
            AverageAnswered(read.Questions, read.Joined),
            read.Questions);
        if (read.EndedAt != null)
        {
            await reads.MarkAsync(talk, ct);
        }
        return view;
    }

    // Rounded half up, and at least 1.
    private static int Minutes(TimeSpan ran)
        => (int)Math.Max(1, (ran.Ticks + (TimeSpan.TicksPerMinute / 2)) / TimeSpan.TicksPerMinute);

    // The mean of min(1, answered / joined) over the newest rounds, as a whole percent rounded half up. Every round has the
    // same joined, so it is one division of whole numbers, and a half is never lost to a rounded share.
    private static int? AverageAnswered(IReadOnlyList<TalkQuestion> questions, int joined)
    {
        var answered = questions
            .Select(q => q.Rounds[^1])
            .Where(r => r.Type is not (QUIZ or QA))
            .Select(r => (long)Math.Min(r.Answered, joined))
            .ToList();
        if (answered.Count == 0 || joined == 0)
        {
            return null;
        }
        var whole = (long)joined * answered.Count;
        return (int)(((200 * answered.Sum()) + whole) / (2 * whole));
    }
}
