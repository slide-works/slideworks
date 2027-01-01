using System.Net.Http.Json;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using ShipLean.Backups;

namespace SlideWorks.WebApi.Tests.Backups.Admin;

// POST /api/admin/backups/test when trying the destination fails unexpectedly.
[TestFixture]
public class AdminBackupsBrokenTests : AdminBackupsFixture
{
    protected override void Configure(IServiceCollection services) =>
        services.Replace(ServiceDescriptor.Singleton<IBackupDestinationFactory, BrokenDestinations>());

    [Test]
    public async Task Test_WhenSomethingUnexpectedFails_ShouldNameNoSecret()
    {
        var response = await Admin.PostAsJsonAsync($"{ROUTE}/test", S3Destination());

        var answer = await JsonAsync(response);
        answer.GetProperty("ok").GetBoolean().ShouldBeFalse();
        answer.GetProperty("message").GetString()
            .ShouldBe("The connection test failed unexpectedly. The server log names the kind of error.");
    }
}
