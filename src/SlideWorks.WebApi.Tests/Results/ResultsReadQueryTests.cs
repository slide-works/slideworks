using System.Data.Common;
using System.Globalization;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Quick;
using SlideWorks.Core.Qa;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.SessionResults;

// SW-12's Measure: the SQL under "Session results read" in docs/measures.md, read from the file as written and run through
// the app's own connection, the SQLite block or the Postgres one by the tier the run uses. The query compares with the
// database's clock, so each talk's times are set back from now, and each test has a window of its own.
[TestFixture]
[CancelAfter(60000)]
public partial class ResultsReadQueryTests : PollTestFixture
{
    private const string MEASURES = "docs/measures.md";
    private const string HEADING = "## Session results read (SW-12)";

    private QuickPollSeed Quick => new(Factory.Services);

    private QuizRowSeed Quiz => new(Factory.Services);

    private QaRowSeed Qa => new(Factory.Services);

    [Test]
    public async Task Query_WhenTalksWereRead_ShouldGiveTheShare()
    {
        var now = Clock.GetUtcNow();
        var ended = now.AddDays(-20);
        await TalkAsync("pick", ended, readAt: ended.AddDays(7));
        await TalkAsync("pick", ended, readAt: ended.AddDays(8));
        await TalkAsync("pick", ended, readAt: null);
        await TalkAsync("nothing", ended, readAt: ended.AddDays(1));
        await TalkAsync("pick", now.AddDays(-3), readAt: now.AddDays(-2));

        var row = await RunAsync(now.AddDays(-30), now);

        row.ShouldBe(new Measure(Talks: 3, ReadInWeek: 1, Share: 0.3333));
    }

    [TestCase("pick", 100)]
    [TestCase("typed text", 102)]
    [TestCase("hidden word", 104)]
    [TestCase("quick poll", 106)]
    [TestCase("quiz answer", 108)]
    [TestCase("open question", 110)]
    [TestCase("answered question", 112)]
    [TestCase("hidden waiting question", 114)]
    public async Task Query_WhenAGuestAnswered_ShouldCountTheTalk(string kind, int daysAgo)
    {
        var ended = Clock.GetUtcNow().AddDays(-daysAgo);
        await TalkAsync(kind, ended, readAt: ended.AddHours(1));

        var row = await RunAsync(ended.AddDays(-1), ended.AddDays(1));

        row.ShouldBe(new Measure(Talks: 1, ReadInWeek: 1, Share: 1));
    }

    // The answered talk beside each one shows that the window reaches them.
    [TestCase("nothing", 200)]
    [TestCase("waiting question", 202)]
    [TestCase("withdrawn question with an upvote", 204)]
    public async Task Query_WhenNoGuestAnswered_ShouldLeaveTheTalkOut(string kind, int daysAgo)
    {
        var ended = Clock.GetUtcNow().AddDays(-daysAgo);
        await TalkAsync(kind, ended, readAt: ended.AddHours(1));
        await TalkAsync("pick", ended, readAt: null);

        var row = await RunAsync(ended.AddDays(-1), ended.AddDays(1));

        row.ShouldBe(new Measure(Talks: 1, ReadInWeek: 0, Share: 0));
    }

    [Test]
    public async Task Query_WhenNoTalkEndedInTheWindow_ShouldGiveNoRow()
    {
        var ended = Clock.GetUtcNow().AddDays(-300);
        await TalkAsync("pick", ended, readAt: null);

        var row = await RunAsync(ended.AddDays(1), ended.AddDays(2));

        row.ShouldBeNull();
    }

    // A talk of a deck of its own with one answer of a kind, ended and read at these times.
    private async Task TalkAsync(string kind, DateTimeOffset endedAt, DateTimeOffset? readAt)
    {
        var talk = await SeedPollAsync();
        await AnswerAsync(talk, kind);
        (await Client.DeleteAsync($"/api/decks/{talk.DeckId}/live")).EnsureSuccessStatusCode();
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var changed = await db.AudienceSessions.Where(s => s.Id == talk.SessionId && s.EndedAt != null)
            .ExecuteUpdateAsync(s => s.SetProperty(x => x.EndedAt, endedAt).SetProperty(x => x.ResultsFirstReadAt, readAt));
        changed.ShouldBe(1);
    }

    private async Task AnswerAsync(SeededPoll talk, string kind)
    {
        switch (kind)
        {
            case "nothing":
                break;
            case "pick":
                await Rows.AnswerAsync((await Rows.RoundAsync(talk.SlideId, talk.SessionId)).Id, "guest-a", 0);
                break;
            case "typed text":
                await Rows.TextAsync((await Rows.RoundAsync(talk.SlideId, talk.SessionId)).Id, "guest-a", "Shorter meetings");
                break;
            case "hidden word":
                var cloud = await Quick.QuickPollAsync(talk.DeckId, talk.SessionId, talk.Slide, QuickPreset.Cloud);
                await Quick.EntryAsync((await Quick.OpenRoundAsync(cloud.Id)).Id, "guest-a", "calm", hidden: true);
                break;
            case "quick poll":
                var quick = await Quick.QuickPollAsync(talk.DeckId, talk.SessionId, talk.Slide);
                await Rows.AnswerAsync((await Quick.RoundAsync(quick.Id)).Id, "guest-a", 0);
                break;
            case "quiz answer":
                await Quiz.QuizAsync(talk.SlideId);
                var run = await Quiz.RunAsync(talk.SlideId, talk.SessionId);
                await Quiz.AnswerAsync((await Quiz.OpenAsync(run, 1)).Id, "guest-a", 0, 1000);
                break;
            case "open question":
                await QuestionAsync(talk, QuestionState.Open);
                break;
            case "answered question":
                await QuestionAsync(talk, QuestionState.Answered);
                break;
            case "waiting question":
                await QuestionAsync(talk, QuestionState.Waiting);
                break;
            case "hidden waiting question":
                await QuestionAsync(talk, QuestionState.Waiting, hidden: true);
                break;
            case "withdrawn question with an upvote":
                var (round, position) = await QuestionAsync(talk, QuestionState.Open);
                await Qa.VoteAsync(round, "guest-voter", position + 1);
                await Qa.WithdrawAsync(round, position + 1);
                break;
            default:
                throw new ArgumentOutOfRangeException(nameof(kind), kind, "Unknown kind of answer.");
        }
    }

    // A question in the Q&A round that going live opened.
    private async Task<(Guid Round, int Position)> QuestionAsync(SeededPoll talk, QuestionState state, bool hidden = false)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var round = await db.PollRounds.AsNoTracking().SingleAsync(r => r.SessionId == talk.SessionId && r.Kind == PollKind.Qa);
        var question = await Qa.QuestionAsync(round.Id, "Why?", state, hidden);
        return (round.Id, question.Position);
    }

    private sealed record Measure(long Talks, long ReadInWeek, double Share);

    // The Measure's one row, or null when it gives none.
    private async Task<Measure?> RunAsync(DateTimeOffset from, DateTimeOffset to)
    {
        using var scope = Factory.Services.CreateScope();
        var connection = scope.ServiceProvider.GetRequiredService<AppDbContext>().Database.GetDbConnection();
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText = MeasureSql();
        AddParameter(command, "@from", from);
        AddParameter(command, "@to", to);
        await using var reader = await command.ExecuteReaderAsync();
        if (!await reader.ReadAsync())
        {
            return null;
        }
        double Number(string column) => Convert.ToDouble(reader.GetValue(reader.GetOrdinal(column)), CultureInfo.InvariantCulture);
        return new Measure((long)Number("talks"), (long)Number("read_in_week"), Number("share"));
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
        var label = TestDb.IsPostgres ? "Postgres:" : "SQLite:";
        var at = text.IndexOf(label, section, StringComparison.Ordinal);
        at.ShouldBeGreaterThanOrEqualTo(0, $"'{HEADING}' in {MEASURES} has no '{label}' block");
        var match = SqlBlock().Match(text, at);
        match.Success.ShouldBeTrue($"'{label}' under '{HEADING}' in {MEASURES} has no ```sql block");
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

    [GeneratedRegex(@"```sql\r?\n(?<sql>.*?)```", RegexOptions.Singleline)]
    private static partial Regex SqlBlock();
}
