using System.Diagnostics;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Quiz;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Features.Quiz.Data;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Quiz;

// The read of one run: 1,000 players don't cost more queries than one.
[TestFixture]
public class QuizResultsQueryTests : QuizResultsFixture
{
    [Test]
    public async Task Get_WithAThousandPlayersAndTwentyQuestions_ShouldTakeTheQueriesOfOnePlayer()
    {
        const int QUESTIONS = 20;
        const int PLAYERS = 1000;
        var (small, smallRun) = await SeedBigAsync(questions: 1, players: 1);
        var (big, bigRun) = await SeedBigAsync(QUESTIONS, PLAYERS);

        var (_, few) = await CountedAsync(async () => (await RunResultsAsync(small, smallRun)).GetRawText());
        var clock = Stopwatch.StartNew();
        var (results, many) = await CountedAsync(async () => (await RunResultsAsync(big, bigRun)).GetRawText());
        await TestContext.Progress.WriteLineAsync(
            $"results: {clock.Elapsed.TotalMilliseconds:0} ms, {many.Count} queries, {results.Length} chars");

        JsonDocument.Parse(results).RootElement.GetProperty("people").GetArrayLength().ShouldBe(PLAYERS);
        few.Count.ShouldBeGreaterThan(0);
        many.Count.ShouldBe(few.Count);
    }

    private async Task<(string Body, IReadOnlyList<string> Sql)> CountedAsync(Func<Task<string>> request)
    {
        var sql = new List<string>();
        Commands.Before = command =>
        {
            lock (sql)
            {
                sql.Add(command);
            }
            return Task.CompletedTask;
        };
        var body = await request();
        Commands.Before = null;
        return (body, sql);
    }

    // Every player answers every question; the rows are written in one save each.
    private async Task<(SeededPoll Seeded, QuizRun Run)> SeedBigAsync(int questions, int players)
    {
        var seeded = await SeedPollAsync();
        var slots = JsonSerializer.Serialize(new
        {
            title = "Big",
            questions = Enumerable.Range(1, questions).Select(q => new { question = $"Question {q}?", options = new[] { "A", "B", "C", "D" } }),
        });
        var settings = new QuizSettings(QuizScoringMode.Speed, 20, PollOpens.OnArrival, [.. Enumerable.Repeat(1, questions)]);
        await Quiz.QuizAsync(seeded.SlideId, settings, slots);
        var run = await RunAsync(seeded);
        var now = Clock.GetUtcNow();
        await ChangeAsync(async db =>
        {
            var poll = await db.Polls.AsNoTracking().SingleAsync(p => p.SlideId == seeded.SlideId);
            var guests = Enumerable.Range(0, players).Select(i => $"{seeded.SlideId:N}-{i}").ToList();
            db.QuizPlayers.AddRange(guests.Select((guest, i) => new QuizPlayer
            {
                Id = Guid.NewGuid(),
                SessionId = seeded.SessionId,
                GuestId = guest,
                Name = $"Player {i}",
                NameKey = $"player {i}",
                CreatedAt = now.AddSeconds(-1),
            }));
            for (var question = 1; question <= questions; question++)
            {
                var round = new PollRound
                {
                    Id = Guid.NewGuid(),
                    PollId = poll.Id,
                    Kind = PollKind.Quiz,
                    SlideId = seeded.SlideId,
                    SessionId = seeded.SessionId,
                    Number = question,
                    QuizRunId = run.Id,
                    Question = question,
                    Correct = 1,
                    OpenedAt = now.AddSeconds(question),
                    ClosedAt = now.AddSeconds(question + 1),
                    LimitMs = 20000,
                    Final = new PollFinal(["A", "B", "C", "D"], [players, 0, 0, 0], players, Question: $"Question {question}?"),
                };
                db.PollRounds.Add(round);
                db.PollAnswers.AddRange(guests.Select((guest, i) => new PollAnswer
                {
                    RoundId = round.Id,
                    GuestId = guest,
                    Picks = [0],
                    ElapsedMs = i * 10,
                    Revision = 1,
                    UpdatedAt = now,
                }));
            }
        });
        return (seeded, run);
    }
}
