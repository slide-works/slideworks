using System.Diagnostics;
using System.Text;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Quiz;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Features.Quiz.Data;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Quiz;

// The CSV of one run: what a guest typed stays text in a spreadsheet, the numbers are the page's, and 1,000 players don't
// cost more queries than one.
[TestFixture]
public class QuizResultsExportTests : QuizResultsFixture
{
    [TestCase("=1+1", "'=1+1")]
    [TestCase("+66 1", "'+66 1")]
    [TestCase("-2", "'-2")]
    [TestCase("@sum", "'@sum")]
    [TestCase("\tTab", "'\tTab")]
    [TestCase("=A1,B2", "\"'=A1,B2\"")]
    [TestCase("Ploy, the first", "\"Ploy, the first\"")]
    [TestCase("The \"one\"", "\"The \"\"one\"\"\"")]
    [TestCase("two\r\nlines", "\"two\r\nlines\"")]
    [TestCase("a;=1", "\"a;=1\"")]
    [TestCase("عبدالرحمن 2", "عبدالرحمن 2")]
    public async Task Export_WhenANameIsAwkward_ShouldKeepItAsText(string name, string cell)
    {
        var seeded = await SeedQuizAsync();
        await PlayerAsync(seeded, "guest-ploy", name);
        var run = await RunAsync(seeded);
        await PlayAsync(run, 1, ("guest-ploy", 0, 3000));

        var csv = await ExportAsync(seeded, run);

        csv.ShouldContain($"\r\n1,{cell},The primary,right,3.000,850\r\n", Case.Sensitive);
    }

    [Test]
    public async Task Export_ShouldHoldTheNumbersThePageShows()
    {
        var seeded = await SeedQuizAsync();
        await PlayerAsync(seeded, "guest-ploy", "Ploy");
        await PlayerAsync(seeded, "guest-noor", "Noor");
        var run = await RunAsync(seeded, scoring: QuizScoringMode.Accuracy);
        await PlayAsync(run, 1, ("guest-ploy", 0, 2500));
        await PlayAsync(run, 2, ("guest-ploy", 0, 1001), ("guest-noor", 1, 4000));

        var response = await Client.GetAsync($"{ResultsUrl(seeded.DeckId)}/{run.Id}/export");
        var bytes = await response.Content.ReadAsByteArrayAsync();

        response.Content.Headers.ContentType!.ToString().ShouldBe("text/csv; charset=utf-8");
        response.Content.Headers.ContentDisposition!.FileName.ShouldNotBeNull().ShouldEndWith($"-{run.Id.ToString()[..8]}.csv");
        bytes.Take(3).ShouldBe(Encoding.UTF8.GetPreamble());
        Encoding.UTF8.GetString(bytes, 3, bytes.Length - 3).ShouldBe(
            "Place,Name,Q1: Who is paged first?,Q1 result (right answer: The primary),Q1 seconds,"
            + "Q2: A page can wait until morning.,Q2 result (right answer: False),Q2 seconds,Points,Total seconds\r\n"
            + "1,Ploy,The primary,right,2.500,True,wrong,1.001,1000,3.501\r\n"
            + "2,Noor,,,,False,right,4.000,1000,24.000\r\n");
    }

    [Test]
    public async Task Export_WithAThousandPlayersAndTwentyQuestions_ShouldTakeTheQueriesOfOnePlayer()
    {
        const int QUESTIONS = 20;
        const int PLAYERS = 1000;
        var (small, smallRun) = await SeedBigAsync(questions: 1, players: 1);
        var (big, bigRun) = await SeedBigAsync(QUESTIONS, PLAYERS);

        var (_, few) = await CountedAsync(() => ExportAsync(small, smallRun));
        var clock = Stopwatch.StartNew();
        var (csv, many) = await CountedAsync(() => ExportAsync(big, bigRun));
        var exported = clock.Elapsed;
        clock.Restart();
        var (results, read) = await CountedAsync(async () => (await RunResultsAsync(big, bigRun)).GetRawText());
        await TestContext.Progress.WriteLineAsync(
            $"export: {exported.TotalMilliseconds:0} ms, {many.Count} queries, {csv.Length} chars; "
            + $"results: {clock.Elapsed.TotalMilliseconds:0} ms, {read.Count} queries, {results.Length} chars");

        csv.Split("\r\n", StringSplitOptions.RemoveEmptyEntries).Length.ShouldBe(PLAYERS + 1);
        few.Count.ShouldBeGreaterThan(0);
        many.Count.ShouldBe(few.Count);
        read.Count.ShouldBe(few.Count);
    }

    private async Task<string> ExportAsync(SeededPoll seeded, QuizRun run)
        => await Client.GetStringAsync($"{ResultsUrl(seeded.DeckId)}/{run.Id}/export");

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
        var slots = System.Text.Json.JsonSerializer.Serialize(new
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
