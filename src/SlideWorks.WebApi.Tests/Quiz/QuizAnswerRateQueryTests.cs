using SlideWorks.WebApi.Tests.Support.Storage;
using System.Data.Common;
using System.Globalization;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Quiz;

// The quiz answer rate measure: the SQL in docs/measures.md, read from the file as written and run through the app's own
// database connection. Quiz rounds are opened, run again and closed through IQuizRounds, so the app writes their JoinedAtClose
// and Final from who joined and what was answered. The poll round is seeded through PollRowSeed, as the poll measure's are.
[TestFixture]
[SqliteOnly("runs the SQLite-dialect quiz answer rate SQL from docs/measures.md")]
public partial class QuizAnswerRateQueryTests : QuizRoundFixture
{
    private const string MEASURES = "docs/measures.md";
    private const string HEADING = "## Quiz answer rate (SW-11)";

    [Test]
    public async Task QuizAnswerRate_WhenAQuestionRanAgain_ShouldCompareItsLastRoundWithThePolls()
    {
        var poll = await SeedPollAsync();
        var quiz = await SeedQuizAsync();
        var from = Clock.GetUtcNow();
        await PollRoundAsync(poll, joined: 4, answers: 1);
        await QuizRoundAsync(quiz, step: Q1, question: 1);
        await JoinAsync(quiz, "guest one");
        await JoinAsync(quiz, "guest two");
        await QuizRoundAsync(quiz, step: Q2, question: 2, "guest one");
        await ReplayAsync(quiz, question: 2, "guest one", "guest two");
        Clock.Advance(TimeSpan.FromMinutes(1));
        var to = Clock.GetUtcNow();
        Clock.Advance(TimeSpan.FromMinutes(1));
        await QuizRoundAsync(quiz, step: Q3, question: 3, "guest one");

        var rows = await MeasureAsync(from, to);

        (await QuizRoundsAsync(quiz)).Select(r => (r.Question, r.JoinedAtClose)).ShouldBe([(1, 0), (2, 2), (2, 2), (3, 2)]);
        rows.ShouldBe([("poll", 1L, 1L, 0.25), ("quiz", 1L, 1L, 1.0)]);
    }

    private async Task PollRoundAsync(SeededPoll poll, int joined, int answers)
    {
        var round = await Rows.RoundAsync(poll.SlideId, poll.SessionId, PollPhase.Open);
        for (var guest = 0; guest < answers; guest++)
        {
            await Rows.AnswerAsync(round.Id, $"guest-{guest}", 0);
        }
        await Rows.CloseAsync(round.Id, joined);
    }

    private Task<int> JoinAsync(SeededPoll quiz, string guest)
        => Factory.Services.GetRequiredService<IAudienceRoster>().JoinAsync(quiz.DeckId, quiz.SessionId.ToString(), guest, $"connection of {guest}");

    private async Task QuizRoundAsync(SeededPoll quiz, int step, int question, params string[] guests)
    {
        var round = await ArriveAndOpenAsync(quiz, step);
        await AnswerAndCloseAsync(quiz, round.Id, question, guests);
    }

    // The presenter runs the question on screen again: a new round, open once its Get ready is over.
    private async Task ReplayAsync(SeededPoll quiz, int question, params string[] guests)
    {
        var at = await AtAsync(quiz, question);
        await RunAsync(rounds => rounds.ReplayAsync(quiz.DeckId, quiz.Slide, at));
        var round = await LastRoundAsync(quiz);
        Clock.Advance(TimeSpan.FromSeconds(3));
        (await RoundsAsync(rounds => rounds.OpenDueAsync(round.Id))).ShouldBeTrue();
        await AnswerAndCloseAsync(quiz, round.Id, question, guests);
    }

    private async Task AnswerAndCloseAsync(SeededPoll quiz, Guid roundId, int question, string[] guests)
    {
        foreach (var guest in guests)
        {
            await Quiz.AnswerAsync(roundId, guest, 0, 1000);
        }
        var at = await AtAsync(quiz, question);
        await RoundsAsync(rounds => rounds.CloseAsync(quiz.DeckId, quiz.Slide, at));
    }

    private async Task<List<(string Kind, long Sessions, long Rounds, double Share)>> MeasureAsync(DateTimeOffset from, DateTimeOffset to)
    {
        using var scope = Factory.Services.CreateScope();
        var connection = scope.ServiceProvider.GetRequiredService<AppDbContext>().Database.GetDbConnection();
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText = MeasureSql();
        AddParameter(command, "@from", from);
        AddParameter(command, "@to", to);
        await using var reader = await command.ExecuteReaderAsync();
        var rows = new List<(string, long, long, double)>();
        while (await reader.ReadAsync())
        {
            rows.Add((reader.GetString(0), reader.GetInt64(1), reader.GetInt64(2), reader.GetDouble(3)));
        }
        return rows;
    }

    private static void AddParameter(DbCommand command, string name, DateTimeOffset value)
    {
        var parameter = command.CreateParameter();
        parameter.ParameterName = name;
        parameter.Value = value.UtcDateTime.ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture);
        command.Parameters.Add(parameter);
    }

    private static string MeasureSql()
    {
        var text = File.ReadAllText(Path.Combine(RepoRoot(), MEASURES));
        var section = text.IndexOf(HEADING, StringComparison.Ordinal);
        section.ShouldBeGreaterThanOrEqualTo(0, $"{MEASURES} has no '{HEADING}' section");
        var match = SqlBlock().Match(text, section);
        match.Success.ShouldBeTrue($"'{HEADING}' in {MEASURES} has no ```sql block");
        return match.Groups["sql"].Value;
    }

    private static string RepoRoot()
    {
        for (var dir = new DirectoryInfo(TestContext.CurrentContext.TestDirectory); dir is not null; dir = dir.Parent)
        {
            if (File.Exists(Path.Combine(dir.FullName, MEASURES)))
            {
                return dir.FullName;
            }
        }
        throw new FileNotFoundException($"No {MEASURES} above {TestContext.CurrentContext.TestDirectory}");
    }

    [GeneratedRegex(@"```sql\n(?<sql>.*?)```", RegexOptions.Singleline)]
    private static partial Regex SqlBlock();
}
