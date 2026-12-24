using System.Net;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.TeamDirectory;
using SlideWorks.WebApi.Features.TeamDirectory.Runs;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.TeamDirectory.Runs;

[TestFixture]
public class SyncRunRaceTests
{
    private const string LOCK = "directory-sync";

    private static FakeTimeProvider Clock() => new(new DateTimeOffset(TimeProvider.System.GetUtcNow().UtcDateTime.Date, TimeSpan.Zero).AddHours(19));

    [Test]
    public async Task Run_WhenTheCommandExitsWhileItsReportIsBeingSaved_ShouldKeepTheReport()
    {
        var save = new WriteHold(WriteHold.Writes("UPDATE", "DirectorySyncRuns"));
        var second = new SecondTransactionWatch();
        var locks = new AdvisoryLockWatch();
        await using var host = new SyncHost(Clock(), services: services => services.ConfigureAppDbContext(options => options.AddInterceptors(save, second, locks)));
        var call = await host.Process.CallAsync();
        using var scim = new ScimClient(host.Port);
        second.Reset();
        locks.Watch(LOCK);
        save.Arm(TestDb.IsPostgres ? locks.SecondAsked : second.SecondStarted);

        var report = scim.PostAsync("SyncRuns", new { id = call.RunId, result = "synced", groupsAdded = 1, groupsRenamed = 0, groupsDeleted = 0, membersAdded = 0, membersRemoved = 0 });
        await Bounded.AwaitAsync(save.Engaged, "The report's write");
        call.Exit(0);
        using var response = await report;
        await host.OverAsync(call.RunId);
        save.Disarm();

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await host.ViewAsync()).GetProperty("state").GetString().ShouldBe("ok");
    }

    [Test]
    public async Task Schedule_WhenTwoInstancesAreDue_ShouldRunOnOne()
    {
        var process = new FakeSyncProcess();
        var insert = new WriteHold(WriteHold.Writes("INSERT", "DirectorySyncRuns"));
        var locks = new AdvisoryLockWatch();
        locks.Watch(LOCK);
        insert.Arm(locks.SecondAsked);
        await using var instances = await TwoInstances.StartAsync(
            Clock(),
            extraConfig: new() { [DirectorySettings.SYNC_COMMAND] = SyncHost.COMMAND },
            configureServices: services =>
            {
                services.AddSingleton<ISyncProcess>(process);
                services.ConfigureAppDbContext(options => options.AddInterceptors(insert, locks));
            },
            hostConfig: DirectoryOn.Config);

        var call = await process.CallAsync();
        // Both looks queue behind the two made at start, so those are over when these answer.
        foreach (var instance in new[] { instances.A, instances.B })
        {
            var look = instance.Services.GetRequiredService<SyncRunner>().RunDueAsync(CancellationToken.None);
            await Bounded.AwaitAsync(look, "A look at the schedule");
            (await look).ShouldBeFalse();
        }

        insert.Engaged.IsCompleted.ShouldBeTrue();
        process.Calls.Items.Count.ShouldBe(1);
        call.Exit(0);
    }
}
