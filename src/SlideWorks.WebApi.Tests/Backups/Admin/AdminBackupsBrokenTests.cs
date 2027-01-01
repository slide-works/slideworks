using System.Net.Http.Json;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using ShipLean.Backups;
using SlideWorks.WebApi.Features.Backups;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Backups.Admin;

// POST /api/admin/backups/test when trying the destination fails unexpectedly.
[TestFixture]
public class AdminBackupsBrokenTests : AdminBackupsFixture
{
    private readonly BrokenDestinations _destinations = new();
    private CapturingLoggerProvider _logs = null!;

    [TearDown]
    public void DisposeLogs() => _logs.Dispose();

    protected override void Configure(IServiceCollection services)
    {
        services.Replace(ServiceDescriptor.Singleton<IBackupDestinationFactory>(_destinations));
        _logs = CapturingLoggerProvider.Replace<BackupSettingsCommands>(services);
    }

    [Test]
    public async Task Test_WhenSomethingUnexpectedFails_ShouldNameNoSecret()
    {
        var response = await Admin.PostAsJsonAsync($"{ROUTE}/test", S3Destination());

        var answer = await JsonAsync(response);
        answer.GetProperty("ok").GetBoolean().ShouldBeFalse();
        answer.GetProperty("message").GetString()
            .ShouldBe("The connection test failed unexpectedly. The server log names the kind of error.");
        _logs.Lines.ShouldContain(line => line.Contains("A backup connection test failed (InvalidOperationException)"));
        _logs.Lines.ShouldNotContain(line => line.Contains("Broke with") || line.Contains(SECRET_KEY));
        _destinations.Disposed.ShouldBeTrue();
    }
}
