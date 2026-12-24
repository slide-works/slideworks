using System.Collections.Immutable;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Polls.Questions;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls.Contracts;

namespace SlideWorks.WebApi.Features.Polls;

// Each round's tally, counted from the database when it is read (D18). A read loads (Picks, Text) of the round's answer rows in
// one query, a key-prefix scan on (RoundId, GuestId), and counts them in memory: picks is a JSON column, so there is no
// provider-neutral GroupBy over it. Nothing is kept between reads, so an answer committed on another pod is always counted,
// and exactly once. ApplyAsync only raises Changed on this pod, so the pump publishes; it carries no delta.
//
// Only a round with OpenedAt set counts. A draft (including a discarded draft) or an unknown id reads as no answers.
//
// A Q&A round (SW-9 Q3) is counted the same way: its options are its PollOption rows, one per question, and a guest's
// upvotes are its answer's picks. A reader passes the round's current option count, and a question added since the last vote
// reads as zero. A singleton: each read opens a scope of its own for the database.
[RegisterSingleton(For = typeof(IPollTallies))]
public sealed class PollTallies(IServiceScopeFactory scopes, ILogger<PollTallies> logger) : IPollTallies
{
    private ImmutableList<Func<PollRoundRef, Task>> _handlers = [];

    public async Task ApplyAsync(PollRoundRef round, IReadOnlyList<int> oldPicks, IReadOnlyList<int> newPicks, bool hadText = false, bool hasText = false)
    {
        foreach (var handler in _handlers)
        {
            try
            {
                await handler(round);
            }
            catch (Exception e) when (e is not OperationCanceledException)
            {
                // The answer is committed: a failing handler must neither fail it nor skip the others.
                logger.LogError(e, "A tally change handler failed for round {RoundId}", round.RoundId);
            }
        }
    }

    public async Task<PollCounts> ReadAsync(string roundId, int optionCount)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        if (await OpenedRoundAsync(db, roundId) is not { } id)
        {
            return new PollCounts(0, new int[optionCount]);
        }
        var answers = await db.PollAnswers.AsNoTracking().Where(a => a.RoundId == id).Select(a => new { a.Picks, a.Text }).ToListAsync();
        var counts = new int[optionCount];
        var answered = 0;
        foreach (var answer in answers)
        {
            if (answer.Picks.Count > 0 || !string.IsNullOrEmpty(answer.Text))
            {
                answered++;
            }
            foreach (var pick in answer.Picks.Where(p => p >= 0 && p < optionCount))
            {
                counts[pick]++;
            }
        }
        return new PollCounts(answered, counts);
    }

    // No type has dots yet, so there is nothing for withDots to leave out.
    public async Task<QuestionCounts> ReadQuestionAsync(string roundId, IQuestionType type, QuestionAsk ask, int textCount, bool withDots)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var values = await OpenedRoundAsync(db, roundId) is { } id
            ? await db.PollAnswers.AsNoTracking().Where(a => a.RoundId == id).Select(a => a.Values).ToListAsync()
            : [];
        // An answer is counted only while it fits the slide: a slide changed under an open round leaves ones that do not.
        var answers = values.OfType<IReadOnlyList<int>>().Where(answer => type.Check(ask, textCount, answer) is null).ToList();
        var results = type.Count(ask, textCount, answers);
        return new QuestionCounts(answers.Count, results, type.Room(ask, results));
    }

    // The round's id when it has been opened, else null.
    private static async Task<Guid?> OpenedRoundAsync(AppDbContext db, string roundId)
        => Guid.TryParse(roundId, out var id) && await db.PollRounds.AsNoTracking().AnyAsync(r => r.Id == id && r.OpenedAt != null)
            ? id
            : null;

    public IDisposable Changed(Func<PollRoundRef, Task> handler)
    {
        ImmutableInterlocked.Update(ref _handlers, list => list.Add(handler));
        return new Subscription(() => ImmutableInterlocked.Update(ref _handlers, list => list.Remove(handler)));
    }

    private sealed class Subscription(Action remove) : IDisposable
    {
        public void Dispose() => remove();
    }
}
