using System.Net;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using ShipLean.Backups;

namespace SlideWorks.WebApi.Tests.Backups.Admin;

// POST /api/admin/backups/run while the host is stopping.
[TestFixture]
public class AdminBackupsStoppingTests : AdminBackupsFixture
{
    protected override void Configure(IServiceCollection services) =>
        services.Replace(ServiceDescriptor.Singleton<IBackupTrigger, StoppingTrigger>());

    [Test]
    public async Task Run_WhenShuttingDown_ShouldSayToTryAgain()
    {
        await SaveSettingsAsync();

        (await RefusalAsync(await Admin.PostAsync($"{ROUTE}/run", null)))
            .ShouldBe((HttpStatusCode.Conflict, "SlideWorks is shutting down. Try again in a minute."));
    }
}
