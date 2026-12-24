using System.Globalization;
using System.Net;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using SlideWorks.WebApi.Features.TeamDirectory;
using SlideWorks.WebApi.Features.TeamDirectory.Runs;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.TeamDirectory.Runs;

// How a run the server started ends (C5): by its report, its exit, its timeout or the server stopping.
[TestFixture]
public class SyncRunTests
{
    private static FakeTimeProvider Clock() => new(new DateTimeOffset(TimeProvider.System.GetUtcNow().UtcDateTime.Date, TimeSpan.Zero).AddHours(19));

    private static object Report(Guid id, string result = "synced", string? message = null) => new
    {
        id,
        result,
        groupsAdded = 1,
        groupsRenamed = 1,
        groupsDeleted = 1,
        membersAdded = 6,
        membersRemoved = 2,
        message,
    };

    private static void ShouldSay(JsonElement view, string message)
    {
        view.GetProperty("state").GetString().ShouldBe("failed");
        view.GetProperty("problem").GetString().ShouldBe(message);
        var run = view.GetProperty("runs").EnumerateArray().ShouldHaveSingleItem();
        run.GetProperty("result").GetString().ShouldBe("failed");
        run.GetProperty("message").GetString().ShouldBe(message);
        view.GetRawText().ShouldNotContain("hunter2");
    }

    [Test]
    public async Task Run_WhenTheCommandReports_ShouldShowItsCounts()
    {
        await using var host = new SyncHost(Clock());
        var call = await host.Process.CallAsync();
        using var scim = new ScimClient(host.Port);

        using var response = await scim.PostAsync("SyncRuns", Report(call.RunId));
        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        // Whatever the command does after its report, the report stands.
        call.Exit(1);
        await host.OverAsync(call.RunId);

        var view = await host.ViewAsync();
        view.GetProperty("state").GetString().ShouldBe("ok");
        view.GetProperty("problem").ValueKind.ShouldBe(JsonValueKind.Null);
        var run = view.GetProperty("runs").EnumerateArray().ShouldHaveSingleItem();
        run.GetProperty("result").GetString().ShouldBe("synced");
        run.GetProperty("teams").GetString().ShouldBe("1 added, 1 renamed, 1 deleted");
        run.GetProperty("people").GetString().ShouldBe("6 added, 2 removed");
        run.GetProperty("message").ValueKind.ShouldBe(JsonValueKind.Null);
    }

    [TestCase(3, "The sync command ended with exit code 3.")]
    [TestCase(0, "The sync command finished without reporting a result.")]
    public async Task Run_WhenTheCommandEndsWithoutReporting_ShouldSayHow(int exit, string message)
    {
        await using var host = new SyncHost(Clock());
        var call = await host.Process.CallAsync();

        call.Exit(exit);
        await host.OverAsync(call.RunId);

        ShouldSay(await host.ViewAsync(), message);
        // The report that comes after finds the run finished.
        using var scim = new ScimClient(host.Port);
        using var late = await scim.PostAsync("SyncRuns", Report(call.RunId));
        late.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        ShouldSay(await host.ViewAsync(), message);
    }

    [Test]
    public async Task Run_WhenItTakesTooLong_ShouldSayItWasStoppedAndRefuseALateReport()
    {
        var clock = Clock();
        await using var host = new SyncHost(clock);
        var call = await host.Process.CallAsync();

        clock.Advance(TimeSpan.FromMinutes(10) - TimeSpan.FromSeconds(1));
        call.Killed.ShouldBeFalse();
        clock.Advance(TimeSpan.FromSeconds(1));
        await host.OverAsync(call.RunId);

        call.Killed.ShouldBeTrue();
        using var scim = new ScimClient(host.Port);
        using var late = await scim.PostAsync("SyncRuns", Report(call.RunId));
        late.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        ShouldSay(await host.ViewAsync(), "The sync command ran for more than 10 minutes and was stopped.");
    }

    // The real command, from the schedule to the message.
    [Test]
    public async Task Run_WhenItTakesTooLong_ShouldStopItAndItsChildren()
    {
        var clock = Clock();
        var command = "sleep 600 & echo $! >&2; wait";
        await using var host = new SyncHost(clock, config: new() { [DirectorySettings.SYNC_COMMAND] = command }, realProcess: true);
        await Bounded.AwaitAsync(host.Stderr.Messages.WhenAsync(lines => lines.Count > 0), "The child's id");
        var child = int.Parse(host.Stderr.Messages.Items[0].Split(' ')[^1], CultureInfo.InvariantCulture);
        ProcessState.IsAlive(child).ShouldBeTrue();

        clock.Advance(TimeSpan.FromMinutes(10));
        await Bounded.AwaitAsync(host.Log.Messages.WhenAsync(lines => lines.Any(l => l.Contains(" failed: ", StringComparison.Ordinal))), "The stopped run");

        await Bounded.UntilAsync(() => Task.FromResult(!ProcessState.IsAlive(child)), "The child's death");
        var view = await host.ViewAsync();
        view.GetProperty("problem").GetString().ShouldBe("The sync command ran for more than 10 minutes and was stopped.");
        view.GetRawText().ShouldNotContain("sleep 600");
    }

    [Test]
    public async Task Run_WhenTheCommandCannotStart_ShouldSaySo()
    {
        var dbPath = TestAppFactory.NewDatabasePath();
        try
        {
            var clock = Clock();
            // The first host's command starts and ends, so the second has no run due until the next time.
            await using var host = new SyncHost(clock, dbPath, new() { [DirectorySettings.SYNC_SCHEDULE] = "18:00" },
                services => services.AddSingleton<ISyncProcess>(new FakeSyncProcess { CannotStart = true }));
            await Bounded.AwaitAsync(host.Log.Messages.WhenAsync(lines => lines.Any(l => l.Contains("failed: ", StringComparison.Ordinal))), "The failed run");

            ShouldSay(await host.ViewAsync(), "The sync command couldn't be started.");
            host.Log.Messages.Items.ShouldAllBe(line => !line.Contains("hunter2", StringComparison.Ordinal));
        }
        finally
        {
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }

    [Test]
    public async Task Run_WhenTheServerStops_ShouldKillTheCommandAndSaySo()
    {
        var clock = Clock();
        var dbPath = TestAppFactory.NewDatabasePath();
        try
        {
            FakeSyncCall call;
            await using (var before = new SyncHost(clock, dbPath))
            {
                call = await before.Process.CallAsync();
            }
            call.Killed.ShouldBeTrue();

            await using var after = new SyncHost(clock, dbPath);

            ShouldSay(await after.ViewAsync(), "The server stopped during the sync.");
        }
        finally
        {
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }
}
