namespace SlideWorks.UnitTest.DirectorySync;

// The promises that matter most: a bad or dangerous pull writes nothing and says why.
[TestFixture]
public class SyncRefusalTests
{
    private const string SAM = "sam@example.com";
    private const string BAD_INPUT = "The script's output wasn't the JSON a sync needs. Nothing was changed.";
    private const string NO_TEAMS = "Refused: the script sent no teams. Nothing was changed.";
    private const string NOBODY = "Refused: the script sent teams with nobody on them. Nothing was changed.";

    private ScimStandIn _slideWorks = null!;
    private SyncTool _tool = null!;

    [SetUp]
    public void SetUp()
    {
        _slideWorks = new ScimStandIn();
        _tool = SyncTool.For(_slideWorks);
    }

    [TearDown]
    public void TearDown()
    {
        _tool.Dispose();
        _slideWorks.Dispose();
    }

    [TestCase("", TestName = "empty")]
    [TestCase(" \n", TestName = "blank")]
    [TestCase("""{"groups":[{"id":"t1","name":"Team 1","emails":["sam@exa""", TestName = "cut off half-way")]
    [TestCase("""{"groups":[]}{"groups":[]}""", TestName = "two values")]
    [TestCase("""{"groups":[]} x""", TestName = "text after the value")]
    [TestCase("""[{"id":"t1","name":"Team 1","emails":[]}]""", TestName = "not an object")]
    [TestCase("{}", TestName = "no groups")]
    [TestCase("""{"groups":{}}""", TestName = "groups not a list")]
    [TestCase("""{"groups":["t1"]}""", TestName = "a team that isn't an object")]
    [TestCase("""{"groups":[{"name":"Team 1","emails":[]}]}""", TestName = "a team with no id")]
    [TestCase("""{"groups":[{"id":"","name":"Team 1","emails":[]}]}""", TestName = "a team with an empty id")]
    [TestCase("""{"groups":[{"id":1,"name":"Team 1","emails":[]}]}""", TestName = "a team with a number for an id")]
    [TestCase("""{"groups":[{"id":"t1","emails":[]}]}""", TestName = "a team with no name")]
    [TestCase("""{"groups":[{"id":"t1","name":"  ","emails":[]}]}""", TestName = "a team with a blank name")]
    [TestCase("""{"groups":[{"id":"t1","name":"Team 1"}]}""", TestName = "emails missing")]
    [TestCase("""{"groups":[{"id":"t1","name":"Team 1","emails":null}]}""", TestName = "emails null")]
    [TestCase("""{"groups":[{"id":"t1","name":"Team 1","emails":{}}]}""", TestName = "emails not a list")]
    [TestCase("""{"groups":[{"id":"t1","name":"A","emails":[]},{"id":"t1","name":"B","emails":[]}]}""", TestName = "a repeated id")]
    public async Task Run_WhenTheInputIsBad_ShouldWriteNothingAndReportIt(string input)
    {
        _slideWorks.Seed("t1", "Team 1", SAM);

        await ShouldStopAsync(input, 1, "failed", BAD_INPUT);
        _slideWorks.ForgetRequests();
        await ShouldStopAsync(input, 1, "failed", BAD_INPUT, "--force");
        _slideWorks.Group("t1").Members.ShouldBe([SAM]);
    }

    [Test]
    public async Task Run_WhenTheInputIsNotUtf8_ShouldWriteNothing()
    {
        _slideWorks.Seed("t1", "Team 1", SAM);
        byte[] input = [.. """{"groups":[{"id":"t1","name":"Caf"""u8, 0xE9, .. """ ","emails":["sam@example.com"]}]}"""u8];

        var outcome = await _tool.RunAsync(input);

        outcome.ExitCode.ShouldBe(1);
        outcome.Errors.ShouldContain(BAD_INPUT);
        _slideWorks.Writes.ShouldBeEmpty();
    }

    [TestCase("""{"groups":[]}""", NO_TEAMS)]
    [TestCase("""{"groups":[{"id":"t1","name":"Team 1","emails":[]}]}""", NOBODY)]
    [TestCase("""{"groups":[{"id":"t1","name":"Team 1","emails":["not an address",null]}]}""", NOBODY)]
    public async Task Run_WhenThePullWouldEmptyTheTeams_ShouldRefuseUnlessForced(string input, string message)
    {
        _slideWorks.Seed("t1", "Team 1", SAM);

        await ShouldStopAsync(input, 2, "refused", message);
        _slideWorks.ForgetRequests();

        var forced = await _tool.RunAsync(input, "--force");

        forced.ExitCode.ShouldBe(0, forced.Errors);
        _slideWorks.Writes.ShouldNotBeEmpty();
        _slideWorks.Groups.SelectMany(g => g.Members).ShouldBeEmpty();
    }

    [Test]
    public async Task Run_WhenNobodyIsOnAnyTeamAndSlideWorksHasNoMembers_ShouldApply()
    {
        var outcome = await _tool.RunAsync(Pull.Of(Pull.Team("t1", "Team 1")));

        outcome.ExitCode.ShouldBe(0, outcome.Errors);
        _slideWorks.Groups.Single().ExternalId.ShouldBe("t1");
    }

    [Test]
    public async Task Run_WhenDeletesAreAtTheLimit_ShouldApply()
    {
        Seed(100);

        var outcome = await _tool.RunAsync(Numbered(80));

        outcome.ExitCode.ShouldBe(0, outcome.Errors);
        _slideWorks.Groups.Count.ShouldBe(80);
    }

    [Test]
    public async Task Run_WhenDeletesAreOneOverTheLimit_ShouldRefuseUnlessForced()
    {
        Seed(100);

        await ShouldStopAsync(Numbered(79), 2, "refused",
            "Refused: this sync would delete 21 of 100 teams, and the limit is 20%. Nothing was changed.");
        _slideWorks.ForgetRequests();

        var forced = await _tool.RunAsync(Numbered(79), "--force");

        forced.ExitCode.ShouldBe(0, forced.Errors);
        _slideWorks.Groups.Count.ShouldBe(79);
    }

    [TestCase(null, null, 2)]
    [TestCase("", null, 2)]
    [TestCase("50", null, 0)]
    [TestCase("49", null, 2)]
    [TestCase(null, "50", 0)]
    [TestCase("0", "50", 0)]
    [TestCase("100", "49", 2)]
    public async Task Run_WhenTheDeleteLimitIsSet_ShouldTakeTheOptionOverTheSetting(string? setting, string? option, int exitCode)
    {
        Seed(4);
        if (setting != null)
        {
            _tool.Settings["SLIDEWORKS_DIRECTORY_SYNC_MAX_DELETE_PERCENT"] = setting;
        }

        var outcome = await _tool.RunAsync(Numbered(2), option == null ? [] : ["--max-delete-percent", option]);

        outcome.ExitCode.ShouldBe(exitCode, outcome.Errors);
        _slideWorks.Groups.Count.ShouldBe(exitCode == 0 ? 2 : 4);
    }

    [TestCase("--everything")]
    [TestCase("--max-delete-percent")]
    [TestCase("--max-delete-percent", "101")]
    [TestCase("--max-delete-percent", "-1")]
    [TestCase("--max-delete-percent", "20%")]
    public async Task Run_WhenUsedWrongly_ShouldExitSixtyFourAndCallNothing(params string[] arguments)
    {
        var outcome = await _tool.RunAsync(Numbered(1), arguments);

        outcome.ExitCode.ShouldBe(64, outcome.Errors);
        _slideWorks.Requests.ShouldBeEmpty();
    }

    [Test]
    public async Task Run_WhenTheDeleteLimitHoldsACommand_ShouldNotRunIt()
    {
        var marker = Path.Combine(_tool.Folder, "ran");
        _tool.Settings["SLIDEWORKS_DIRECTORY_SYNC_MAX_DELETE_PERCENT"] = $"a[$(touch {marker})]";

        var outcome = await _tool.RunAsync(Numbered(1));

        outcome.ExitCode.ShouldBe(64, outcome.Errors);
        File.Exists(marker).ShouldBeFalse();
    }

    [Test]
    public async Task Run_WhenThereIsNoAddress_ShouldExitSixtyFour()
    {
        _tool.Settings.Clear();

        var outcome = await _tool.RunAsync(Numbered(1));

        outcome.ExitCode.ShouldBe(64, outcome.Errors);
    }

    [Test]
    public async Task Run_WhenAskedForHelp_ShouldExitZeroWithoutSettings()
    {
        _tool.Settings.Clear();

        var outcome = await _tool.RunAsync("", "--help");

        outcome.ExitCode.ShouldBe(0, outcome.Errors);
        outcome.Output.ShouldContain("--max-delete-percent");
    }

    private void Seed(int teams)
    {
        for (var i = 1; i <= teams; i++)
        {
            _slideWorks.Seed($"t{i}", $"Team {i}", SAM);
        }
    }

    private static string Numbered(int teams)
        => Pull.Of([.. Enumerable.Range(1, teams).Select(i => Pull.Team($"t{i}", $"Team {i}", SAM))]);

    private async Task ShouldStopAsync(string input, int exitCode, string result, string message, params string[] arguments)
    {
        var outcome = await _tool.RunAsync(input, arguments);

        outcome.ExitCode.ShouldBe(exitCode, outcome.Errors);
        outcome.Errors.ShouldContain(message);
        _slideWorks.Writes.ShouldBeEmpty();
        _slideWorks.Report["result"]!.GetValue<string>().ShouldBe(result);
        _slideWorks.Report["message"]!.GetValue<string>().ShouldBe(message);
    }
}
