using System.Net;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using ShipLean.Backups;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Backups.Admin;

// POST /api/admin/backups/run while a run is held open.
[TestFixture]
public class AdminBackupsBusyTests : AdminBackupsFixture
{
    private HeldDatabase _database = null!;

    protected override void Configure(IServiceCollection services)
    {
        _database = new HeldDatabase();
        services.Replace(ServiceDescriptor.Singleton<IBackupDatabase>(_database));
    }

    [Test]
    public async Task Run_WhenOneIsRunning_ShouldBe409()
    {
        await Factory.Services.GetRequiredService<SlideWorks.WebApi.Features.Backups.IBackupSettings>().SaveAsync(
            true, new BackupDestinationConfig("folder", null, new FolderDestinationConfig(NewFolder())), DAILY, 14, PASSPHRASE, default);
        var first = await JsonAsync(await Admin.PostAsync($"{ROUTE}/run", null));

        var second = await Admin.PostAsync($"{ROUTE}/run", null);

        try
        {
            first.GetProperty("state").GetString().ShouldBe("running");
            first.GetProperty("runs")[0].GetProperty("result").GetString().ShouldBe("running");
            (await RefusalAsync(second))
            .ShouldBe((HttpStatusCode.Conflict, "A backup is already running."));
        }
        finally
        {
            _database.Release();
            await Bounded.UntilAsync(
                async () => (await ViewAsync()).GetProperty("state").GetString() != "running", "the held run to end");
        }
    }
}
