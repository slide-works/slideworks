using Microsoft.Extensions.Time.Testing;
using SlideWorks.WebApi.Features.TeamDirectory;
using SlideWorks.WebApi.Features.TeamDirectory.Data;
using SlideWorks.WebApi.Features.TeamDirectory.Listener;
using SlideWorks.WebApi.Features.TeamDirectory.Runs;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.TeamDirectory.Runs;

// When the command starts (C5), with the default schedule of 06:00 and 18:00 UTC.
[TestFixture]
public class SyncScheduleTests
{
    private static readonly DateTimeOffset TODAY = new(TimeProvider.System.GetUtcNow().UtcDateTime.Date, TimeSpan.Zero);

    private static FakeTimeProvider ClockAt(int hour, int minute = 0) => new(TODAY.AddHours(hour).AddMinutes(minute));

    private static async Task FinishAsync(SyncHost host, FakeSyncCall call)
    {
        call.Exit(0);
        await host.OverAsync(call.RunId);
    }

    [Test]
    public async Task Schedule_WhenThereAreNoRuns_ShouldRunAtOnceWithTheListenersAddress()
    {
        await using var host = new SyncHost(ClockAt(12));

        var call = await host.Process.CallAsync();

        call.Command.ShouldBe(SyncHost.COMMAND);
        call.Environment[SyncRunner.URL_VARIABLE].ShouldBe($"http://127.0.0.1:{host.Port}{DirectoryListener.BASE_PATH}");
        var view = await host.ViewAsync();
        view.GetProperty("state").GetString().ShouldBe("running");
        view.GetProperty("nextSync").GetString().ShouldBe("today at 18:00 UTC");
        await FinishAsync(host, call);
    }

    [Test]
    public async Task Schedule_WhenATimePasses_ShouldRunOnce()
    {
        var clock = ClockAt(5, 59);
        await using var host = new SyncHost(clock);
        await FinishAsync(host, await host.Process.CallAsync());

        clock.Advance(TimeSpan.FromMinutes(1));
        await FinishAsync(host, await host.Process.CallAsync(2));
        clock.Advance(SyncScheduler.Interval);

        (await host.RunDueAsync()).ShouldBeFalse();
        host.Process.Calls.Items.Count.ShouldBe(2);
        (await host.ViewAsync()).GetProperty("runs").GetArrayLength().ShouldBe(2);
    }

    [Test]
    public async Task Schedule_WhenARestartFollowsMissedTimes_ShouldRunOnce()
    {
        var clock = ClockAt(5);
        var dbPath = TestAppFactory.NewDatabasePath();
        try
        {
            await using (var before = new SyncHost(clock, dbPath))
            {
                await FinishAsync(before, await before.Process.CallAsync());
            }
            // 06:00, 18:00 and the next 06:00 go by while the server is down.
            clock.Advance(TimeSpan.FromHours(26));

            await using var after = new SyncHost(clock, dbPath);
            await FinishAsync(after, await after.Process.CallAsync());

            (await after.RunDueAsync()).ShouldBeFalse();
            after.Process.Calls.Items.Count.ShouldBe(1);
        }
        finally
        {
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }

    [Test]
    public async Task Schedule_WhenARestartFollowsARun_ShouldNotRunAgain()
    {
        var clock = ClockAt(6, 30);
        var dbPath = TestAppFactory.NewDatabasePath();
        try
        {
            await using (var before = new SyncHost(clock, dbPath))
            {
                await FinishAsync(before, await before.Process.CallAsync());
                before.Process.Calls.Items.Count.ShouldBe(1);
            }
            clock.Advance(TimeSpan.FromHours(1));

            await using var after = new SyncHost(clock, dbPath);

            (await after.RunDueAsync()).ShouldBeFalse();
            after.Process.Calls.Items.ShouldBeEmpty();
        }
        finally
        {
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }

    [Test]
    public async Task Schedule_WhenARunIsStillGoingAtTheNextTime_ShouldNotStartAnother()
    {
        var clock = ClockAt(5, 55);
        await using var host = new SyncHost(clock, config: new() { [DirectorySettings.SYNC_TIMEOUT_MINUTES] = "120" });
        var call = await host.Process.CallAsync();

        clock.Advance(TimeSpan.FromMinutes(10));

        (await host.RunDueAsync()).ShouldBeFalse();
        host.Process.Calls.Items.Count.ShouldBe(1);
        // Once it is over, the time that passed meanwhile is owed one run.
        call.Exit(0);
        await FinishAsync(host, await host.Process.CallAsync(2));
    }

    // A Running row nobody is going to finish: its instance died.
    [TestCase(11, "running")]
    [TestCase(12, "failed")]
    public async Task Schedule_WhenARunningRunIsOlderThanItsTimeout_ShouldFinishItAsFailed(int minutesOld, string state)
    {
        var clock = ClockAt(12);
        // No command: nothing starts, and the abandoned run is all there is.
        await using var host = new SyncHost(clock, config: new() { [DirectorySettings.SYNC_COMMAND] = "" });
        await TeamSeed.SyncRunAsync(host.Factory, DirectorySyncResult.Running, clock.GetUtcNow().AddMinutes(-minutesOld));

        (await host.RunDueAsync()).ShouldBeFalse();

        var view = await host.ViewAsync();
        view.GetProperty("state").GetString().ShouldBe(state);
        view.GetProperty("problem").GetString().ShouldBe(state == "failed" ? "The server stopped during the sync." : null);
        view.GetProperty("nextSync").GetString().ShouldBeNull();
        host.Process.Calls.Items.ShouldBeEmpty();
    }
}
