using System.Diagnostics;

namespace SlideWorks.UnitTest.DirectorySync;

[TestFixture]
public class SyncFailureTests
{
    private const string SECRET = "sam.secret@example.com";

    private static readonly string _threeTeams = Pull.Of(
        Pull.Team(SECRET, "Team 1", SECRET),
        Pull.Team("t2", "Team 2", SECRET),
        Pull.Team("t3", "Team 3", SECRET));

    [Test]
    public async Task Run_WhenAWriteFailsPartWay_ShouldReportHowFarItGot()
    {
        const string MESSAGE = "The sync stopped part way, after 1 of 3 changes. The next one finishes the rest.";
        using var slideWorks = new ScimStandIn { FailingWrite = 2 };
        using var tool = SyncTool.For(slideWorks);

        var outcome = await tool.RunAsync(_threeTeams);

        outcome.ExitCode.ShouldBe(1, outcome.Errors);
        outcome.Errors.ShouldContain(MESSAGE);
        outcome.Errors.ShouldNotContain("@");
        slideWorks.Writes.Count.ShouldBe(2);
        slideWorks.Report["result"]!.GetValue<string>().ShouldBe("failed");
        slideWorks.Report["message"]!.GetValue<string>().ShouldBe(MESSAGE);
        slideWorks.Report["groupsAdded"]!.GetValue<int>().ShouldBe(1);
        slideWorks.Report["membersAdded"]!.GetValue<int>().ShouldBe(1);
    }

    [Test]
    public async Task Run_WhenSlideWorksIsDown_ShouldExitOne()
    {
        using var tool = new SyncTool();
        tool.Settings["SLIDEWORKS_DIRECTORY_URL"] = "http://127.0.0.1:9/scim/v2";

        var outcome = await tool.RunAsync(_threeTeams);

        outcome.ExitCode.ShouldBe(1, outcome.Errors);
        outcome.Errors.ShouldContain("SlideWorks couldn't be reached. Nothing was changed.");
        outcome.Errors.ShouldContain("this result wasn't recorded");
        outcome.Errors.ShouldNotContain("@");
    }

    [Test]
    public async Task Run_WhenSlideWorksIsDownForARefusal_ShouldExitOne()
    {
        using var tool = new SyncTool();
        tool.Settings["SLIDEWORKS_DIRECTORY_URL"] = "http://127.0.0.1:9/scim/v2";

        var outcome = await tool.RunAsync("""{"groups":[]}""");

        outcome.ExitCode.ShouldBe(1, outcome.Errors);
        outcome.Errors.ShouldContain("Refused: the script sent no teams. Nothing was changed.");
    }

    [Test]
    public async Task Run_WhenTheTeamsCantBeRead_ShouldWriteNothing()
    {
        const string MESSAGE = "SlideWorks' list of teams couldn't be read. Nothing was changed.";
        using var slideWorks = new ScimStandIn { ListStatus = 500 };
        using var tool = SyncTool.For(slideWorks);

        var outcome = await tool.RunAsync(_threeTeams);

        outcome.ExitCode.ShouldBe(1, outcome.Errors);
        slideWorks.Writes.ShouldBeEmpty();
        slideWorks.Report["message"]!.GetValue<string>().ShouldBe(MESSAGE);
    }

    [Test]
    public async Task Run_WhenTheResultIsRefused_ShouldExitOne()
    {
        using var slideWorks = new ScimStandIn { ReportStatus = 409 };
        using var tool = SyncTool.For(slideWorks);

        var outcome = await tool.RunAsync(_threeTeams);

        outcome.ExitCode.ShouldBe(1, outcome.Errors);
        outcome.Errors.ShouldContain("SlideWorks didn't record this result (HTTP 409).");
        slideWorks.Groups.Count.ShouldBe(3);
    }

    [Test]
    public async Task Run_WhenStopped_ShouldLeaveNoTemporaryFiles()
    {
        using var slideWorks = new ScimStandIn { Holding = true };
        using var tool = SyncTool.For(slideWorks);
        using var process = tool.Start();
        await process.StandardInput.WriteAsync(_threeTeams);
        process.StandardInput.Close();
        await Task.WhenAny(slideWorks.Asked, Task.Delay(TimeSpan.FromSeconds(60), TimeProvider.System));
        slideWorks.Asked.IsCompleted.ShouldBeTrue("the tool never called");
        Directory.EnumerateFiles(tool.Folder, "input", SearchOption.AllDirectories).ShouldHaveSingleItem();

        using var kill = Process.Start("kill", ["-TERM", $"{process.Id}"]);
        await SyncTool.ExitAsync(process);

        process.ExitCode.ShouldBe(143);
        Directory.EnumerateFileSystemEntries(tool.Folder).ShouldBeEmpty();
    }
}
