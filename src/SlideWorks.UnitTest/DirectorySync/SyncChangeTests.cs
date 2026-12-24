namespace SlideWorks.UnitTest.DirectorySync;

[TestFixture]
public class SyncChangeTests
{
    private const string SAM = "sam@example.com";
    private const string MIRA = "mira@example.com";
    private const string ALEX = "alex@example.com";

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

    [Test]
    public async Task Run_WhenRunTwice_ShouldChangeNothingTheSecondTime()
    {
        var pull = Pull.Of(Pull.Team("pay", "Payments", SAM, MIRA), Pull.Team("web", "Web", ALEX));

        var first = await _tool.RunAsync(pull);

        first.ExitCode.ShouldBe(0, first.Errors);
        _slideWorks.Group("pay").Members.ShouldBe([MIRA, SAM]);
        _slideWorks.Writes.Count.ShouldBe(2);
        ShouldHaveReported("synced", 2, 0, 0, 3, 0);
        _slideWorks.ForgetRequests();

        var second = await _tool.RunAsync(pull);

        second.ExitCode.ShouldBe(0, second.Errors);
        _slideWorks.Requests.Count.ShouldBe(2);
        _slideWorks.Writes.ShouldBeEmpty();
        ShouldHaveReported("synced", 0, 0, 0, 0, 0);
        _slideWorks.Report["message"].ShouldBeNull();
    }

    [Test]
    public async Task Run_WhenATeamIsRenamed_ShouldKeepItsIdAndCountTheRename()
    {
        _slideWorks.Seed("pay", "Payments", SAM);
        var id = _slideWorks.Group("pay").Id;

        var outcome = await _tool.RunAsync(Pull.Of(Pull.Team("pay", "Billing", SAM)));

        outcome.ExitCode.ShouldBe(0, outcome.Errors);
        _slideWorks.Group("pay").ShouldSatisfyAllConditions(g => g.Id.ShouldBe(id), g => g.Name.ShouldBe("Billing"));
        ShouldHaveReported("synced", 0, 1, 0, 0, 0);
    }

    [Test]
    public async Task Run_WhenAMemberIsAddedAndOneRemoved_ShouldCountBoth()
    {
        _slideWorks.Seed("pay", "Payments", SAM, MIRA);

        var outcome = await _tool.RunAsync(Pull.Of(Pull.Team("pay", "Payments", SAM, ALEX)));

        outcome.ExitCode.ShouldBe(0, outcome.Errors);
        _slideWorks.Group("pay").Members.ShouldBe([ALEX, SAM]);
        _slideWorks.Writes.Single().Method.ShouldBe("PUT");
        ShouldHaveReported("synced", 0, 0, 0, 1, 1);
    }

    [Test]
    public async Task Run_WhenATeamIsLeftOut_ShouldDeleteIt()
    {
        SeedNumbered(5);

        var outcome = await _tool.RunAsync(Numbered(4));

        outcome.ExitCode.ShouldBe(0, outcome.Errors);
        _slideWorks.Groups.Select(g => g.ExternalId).ShouldBe(["t1", "t2", "t3", "t4"]);
        ShouldHaveReported("synced", 0, 0, 1, 0, 1);
    }

    [Test]
    public async Task Run_WhenThereIsEveryKindOfChange_ShouldDeleteLast()
    {
        SeedNumbered(5);
        var pull = Pull.Of(
            Pull.Team("t1", "Renamed", SAM),
            Pull.Team("t2", "Team 2", SAM),
            Pull.Team("t3", "Team 3", SAM),
            Pull.Team("t4", "Team 4", SAM),
            Pull.Team("new", "New", MIRA));

        var outcome = await _tool.RunAsync(pull);

        outcome.ExitCode.ShouldBe(0, outcome.Errors);
        _slideWorks.Writes.Select(w => w.Method).ShouldBe(["POST", "PUT", "DELETE"]);
        ShouldHaveReported("synced", 1, 1, 1, 1, 1);
    }

    [TestCase(1201, 500, new[] { 1, 501, 1001 })]
    [TestCase(5, 2, new[] { 1, 3, 5 })]
    public async Task Run_WhenThereAreSeveralPages_ShouldReadThemAllBeforeWriting(int teams, int pageCap, int[] starts)
    {
        using var slideWorks = new ScimStandIn { PageCap = pageCap };
        using var tool = SyncTool.For(slideWorks);
        for (var i = 1; i <= teams; i++)
        {
            slideWorks.Seed($"t{i}", $"Team {i}", SAM);
        }

        var outcome = await tool.RunAsync(Numbered(teams));

        outcome.ExitCode.ShouldBe(0, outcome.Errors);
        slideWorks.Requests.Where(r => r.Method == "GET").Select(r => r.PathAndQuery)
            .ShouldBe(starts.Select(s => $"/scim/v2/Groups?startIndex={s}&count=500"));
        slideWorks.Writes.ShouldBeEmpty();
    }

    [Test]
    public async Task Run_WhenTenThousandTeamsAlreadyMatch_ShouldWriteNothing()
    {
        for (var i = 1; i <= 10_000; i++)
        {
            _slideWorks.Seed($"t{i}", $"Team {i}", SAM);
        }

        var outcome = await _tool.RunAsync(Numbered(10_000));

        outcome.ExitCode.ShouldBe(0, outcome.Errors);
        _slideWorks.Requests.Count(r => r.Method == "GET").ShouldBe(20);
        _slideWorks.Writes.ShouldBeEmpty();
    }

    [Test]
    public async Task Run_WhenATeamHasFiveThousandMembers_ShouldSendThemAllAndThenNothing()
    {
        var emails = Enumerable.Range(1, 5000).Select(i => $"person{i}@example.com").ToArray();
        var pull = Pull.Of(Pull.Team("all", "Everyone", emails));

        var first = await _tool.RunAsync(pull);

        first.ExitCode.ShouldBe(0, first.Errors);
        _slideWorks.Group("all").Members.Count.ShouldBe(5000);
        _slideWorks.ForgetRequests();

        (await _tool.RunAsync(pull)).ExitCode.ShouldBe(0);

        _slideWorks.Requests.ShouldNotBeEmpty();
        _slideWorks.Writes.ShouldBeEmpty();
    }

    [Test]
    public async Task Run_WhenAProxyIsSet_ShouldNotUseIt()
    {
        _tool.Settings["HTTP_PROXY"] = "http://127.0.0.1:9";
        _tool.Settings["http_proxy"] = "http://127.0.0.1:9";
        _tool.Settings["ALL_PROXY"] = "http://127.0.0.1:9";

        var outcome = await _tool.RunAsync(Numbered(1));

        outcome.ExitCode.ShouldBe(0, outcome.Errors);
        _slideWorks.Groups.Count.ShouldBe(1);
    }

    [Test]
    public async Task Run_WhenOnlyThePortAndARunIdAreSet_ShouldFindSlideWorksAndFinishThatRun()
    {
        const string RUN = "3f0c6c0e-8d0a-4f3c-9a55-0d6a4b7f2e11";
        _tool.Settings.Remove("SLIDEWORKS_DIRECTORY_URL");
        _tool.Settings["SLIDEWORKS_DIRECTORY_PORT"] = $"{_slideWorks.Port}";
        _tool.Settings["SLIDEWORKS_DIRECTORY_RUN_ID"] = RUN;

        var outcome = await _tool.RunAsync(Numbered(1));

        outcome.ExitCode.ShouldBe(0, outcome.Errors);
        _slideWorks.Report["id"]!.GetValue<string>().ShouldBe(RUN);
    }

    private void SeedNumbered(int teams)
    {
        for (var i = 1; i <= teams; i++)
        {
            _slideWorks.Seed($"t{i}", $"Team {i}", SAM);
        }
    }

    private static string Numbered(int teams)
        => Pull.Of([.. Enumerable.Range(1, teams).Select(i => Pull.Team($"t{i}", $"Team {i}", SAM))]);

    private void ShouldHaveReported(string result, int added, int renamed, int deleted, int joined, int left)
    {
        var report = _slideWorks.Report;
        report["result"]!.GetValue<string>().ShouldBe(result);
        new[] { "groupsAdded", "groupsRenamed", "groupsDeleted", "membersAdded", "membersRemoved" }
            .Select(n => report[n]!.GetValue<int>())
            .ShouldBe([added, renamed, deleted, joined, left]);
    }
}
