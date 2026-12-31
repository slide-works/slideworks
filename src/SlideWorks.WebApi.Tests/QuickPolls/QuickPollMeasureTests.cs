using System.Data.Common;
using System.Globalization;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls.Quick;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.QuickPolls;

// SW-619's Measure: the SQL under "Quick polls" in docs/measures.md, read from the file as written and run through the app's
// own connection, the SQLite block or the Postgres one by the tier the run uses. Talks of other tests stay outside the
// window: each test's starts after the clock has moved past them.
[TestFixture]
[CancelAfter(60000)]
public partial class QuickPollMeasureTests : QuickPollKeepingFixture
{
    private const string MEASURES = "docs/measures.md";
    private const string HEADING = "## Quick polls (SW-619)";

    [Test]
    public async Task Measure_WhenTalksHadQuickPolls_ShouldGiveTheShareAndTheAverage()
    {
        var from = NextWindow();
        var two = await LiveDeckAsync();
        await AskedAsync(two);
        await AskedAsync(two, QuickPreset.Rating, values: [4, 5]);
        await AskedAsync(two, values: []);
        await EndTalkAsync(two.DeckId);
        var one = await LiveDeckAsync();
        await AskedAsync(one, QuickPreset.Number, values: [38]);
        await EndTalkAsync(one.DeckId);
        var unanswered = await LiveDeckAsync();
        await AskedAsync(unanswered, values: []);
        await EndTalkAsync(unanswered.DeckId);
        var none = await LiveDeckAsync();
        await EndTalkAsync(none.DeckId);
        var stillLive = await LiveDeckAsync();
        await AskedAsync(stillLive);
        Clock.Advance(TimeSpan.FromMinutes(1));

        var row = await RunAsync(from, Clock.GetUtcNow());

        row.ShouldBe(new Measure(Talks: 4, WithQuickPoll: 2, Share: 0.5, PollsPerTalk: 0.75));
    }

    // A word cloud or short text has no poll rounds: it is kept by a stored entry, hidden or not, in a closed round.
    [Test]
    public async Task Measure_WhenTalksAskedForWords_ShouldCountThePollsWithAStoredEntry()
    {
        var from = NextWindow();
        var words = await LiveDeckAsync();
        await WrittenAsync(words, QuickPreset.Cloud, hidden: false, "Coffee", "Tea");
        await WrittenAsync(words, QuickPreset.Text, hidden: true, "Pair more");
        await WrittenAsync(words, QuickPreset.Text, hidden: false);
        await EndTalkAsync(words.DeckId);
        var nothing = await LiveDeckAsync();
        await WrittenAsync(nothing, QuickPreset.Cloud, hidden: false);
        await EndTalkAsync(nothing.DeckId);
        Clock.Advance(TimeSpan.FromMinutes(1));

        var row = await RunAsync(from, Clock.GetUtcNow());

        row.ShouldBe(new Measure(Talks: 2, WithQuickPoll: 1, Share: 0.5, PollsPerTalk: 1));
    }

    // A closed quick word cloud or short text, dismissed as after Back, with one guest's entry for each text.
    private async Task WrittenAsync(SeededPoll deck, QuickPreset preset, bool hidden, params string[] texts)
    {
        var quick = await Quick.QuickPollAsync(deck.DeckId, deck.SessionId, SLIDE, preset, QUESTION);
        var round = await Quick.OpenRoundAsync(quick.Id);
        for (var i = 0; i < texts.Length; i++)
        {
            await Quick.EntryAsync(round.Id, $"guest-{i}", texts[i], hidden);
        }
        await Quick.CloseOpenRoundAsync(round.Id);
        await Quick.DismissAsync(quick.Id);
        Clock.Advance(TimeSpan.FromSeconds(1));
    }

    [Test]
    public async Task Measure_WhenNoTalkEndedInTheWindow_ShouldGiveNullAndNotFail()
    {
        var from = NextWindow();
        var live = await LiveDeckAsync();
        await AskedAsync(live);
        Clock.Advance(TimeSpan.FromMinutes(1));

        var row = await RunAsync(from, Clock.GetUtcNow());

        row.ShouldBe(new Measure(Talks: 0, WithQuickPoll: 0, Share: null, PollsPerTalk: null));
    }

    // A time after every talk ended so far. The parameters carry whole seconds, so the clock moves well past them.
    private DateTimeOffset NextWindow()
    {
        Clock.Advance(TimeSpan.FromMinutes(1));
        return Clock.GetUtcNow();
    }

    private sealed record Measure(long Talks, long WithQuickPoll, double? Share, double? PollsPerTalk);

    private async Task<Measure> RunAsync(DateTimeOffset from, DateTimeOffset to)
    {
        using var scope = Factory.Services.CreateScope();
        var connection = scope.ServiceProvider.GetRequiredService<AppDbContext>().Database.GetDbConnection();
        await connection.OpenAsync();
        await using var command = connection.CreateCommand();
        command.CommandText = MeasureSql();
        AddParameter(command, "@from", from);
        AddParameter(command, "@to", to);
        await using var reader = await command.ExecuteReaderAsync();
        (await reader.ReadAsync()).ShouldBeTrue("the Measure's SQL answered no row");
        double? Number(string column)
        {
            var at = reader.GetOrdinal(column);
            return reader.IsDBNull(at) ? null : Convert.ToDouble(reader.GetValue(at), CultureInfo.InvariantCulture);
        }
        return new Measure((long)Number("talks")!, (long)Number("talks_with_quick_poll")!, Number("share"), Number("polls_per_talk"));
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
