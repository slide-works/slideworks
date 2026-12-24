using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.TeamDirectory;
using SlideWorks.WebApi.Infrastructure.Setup;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.TeamDirectory;

[TestFixture]
public class DirectorySettingsTests : ApiTestFixture
{
    [Test]
    public async Task Startup_WhenThePortIsUnset_ShouldReportTheDirectoryOff()
    {
        await using var scope = Factory.Services.CreateAsyncScope();

        var view = await scope.ServiceProvider.GetRequiredService<IDirectoryStatus>().ViewAsync();
        var membership = scope.ServiceProvider.GetRequiredService<IGroupMembership>();
        var settings = scope.ServiceProvider.GetRequiredService<DirectorySettings>();

        view.ShouldBeNull();
        membership.On.ShouldBeFalse();
        settings.Name.ShouldBe("Team directory");
        settings.Schedule.ShouldBe([new TimeOnly(6, 0), new TimeOnly(18, 0)]);
        settings.SyncTimeout.ShouldBe(TimeSpan.FromMinutes(10));
    }

    [Test]
    public async Task Startup_WhenTheSettingsAreGood_ShouldReadThem()
    {
        var dbPath = TestAppFactory.NewDatabasePath();
        try
        {
            var port = DirectoryOn.FreePort();
            await using var factory = TestAppFactory.Create(dbPath, Clock, new Dictionary<string, string?>
            {
                [DirectorySettings.PORT] = port.ToString(),
                [DirectorySettings.NAME] = new string('n', 40),
                [DirectorySettings.SYNC_COMMAND] = "true",
                [DirectorySettings.SYNC_SCHEDULE] = "18:00, 06:30,18:00",
                [DirectorySettings.SYNC_TIMEOUT_MINUTES] = "120",
                // The sync tool's alone: the server never reads it.
                ["SLIDEWORKS_DIRECTORY_SYNC_MAX_DELETE_PERCENT"] = "not a number",
            });

            var settings = factory.Services.GetRequiredService<DirectorySettings>();

            settings.Port.ShouldBe(port);
            settings.On.ShouldBeTrue();
            settings.Name.ShouldBe(new string('n', 40));
            settings.SyncCommand.ShouldBe("true");
            settings.Schedule.ShouldBe([new TimeOnly(6, 30), new TimeOnly(18, 0)]);
            settings.SyncTimeout.ShouldBe(TimeSpan.FromMinutes(120));
        }
        finally
        {
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }

    // A compose file passes every setting, empty unless the deployment sets it.
    [TestCase("")]
    [TestCase("   ")]
    public async Task Startup_WhenEverySettingIsBlank_ShouldTakeTheDefaults(string blank)
    {
        var dbPath = TestAppFactory.NewDatabasePath();
        try
        {
            string[] keys =
            [
                DirectorySettings.PORT, DirectorySettings.NAME, DirectorySettings.SYNC_COMMAND, DirectorySettings.SYNC_SCHEDULE,
                DirectorySettings.SYNC_TIMEOUT_MINUTES, "SLIDEWORKS_DIRECTORY_SYNC_MAX_DELETE_PERCENT",
            ];
            await using var factory = TestAppFactory.Create(dbPath, Clock, keys.ToDictionary(key => key, _ => (string?)blank));

            var settings = factory.Services.GetRequiredService<DirectorySettings>();

            settings.On.ShouldBeFalse();
            settings.Name.ShouldBe("Team directory");
            settings.SyncCommand.ShouldBeNull();
            settings.Schedule.ShouldBe([new TimeOnly(6, 0), new TimeOnly(18, 0)]);
            settings.SyncTimeout.ShouldBe(TimeSpan.FromMinutes(10));
        }
        finally
        {
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }

    [TestCase(DirectorySettings.PORT, "0")]
    [TestCase(DirectorySettings.PORT, "65536")]
    [TestCase(DirectorySettings.PORT, "eighty")]
    [TestCase(DirectorySettings.NAME, "A name that is longer than forty characters")]
    [TestCase(DirectorySettings.SYNC_SCHEDULE, "6:00")]
    [TestCase(DirectorySettings.SYNC_SCHEDULE, "06:00,,18:00")]
    [TestCase(DirectorySettings.SYNC_SCHEDULE, "25:00")]
    [TestCase(DirectorySettings.SYNC_TIMEOUT_MINUTES, "0")]
    [TestCase(DirectorySettings.SYNC_TIMEOUT_MINUTES, "121")]
    [TestCase(DirectorySettings.SYNC_TIMEOUT_MINUTES, "ten")]
    [TestCase(DirectorySettings.SYNC_COMMAND, "true")]
    public async Task Startup_WhenASettingIsWrong_ShouldRefuseAndNameIt(string setting, string value)
    {
        var dbPath = TestAppFactory.NewDatabasePath();
        CapturingLoggerProvider? logs = null;
        try
        {
            await using var factory = TestAppFactory.Create(
                dbPath,
                Clock,
                new Dictionary<string, string?> { [setting] = value },
                configureServices: services => logs = CapturingLoggerProvider.Replace<StartupChecks.IRefusals>(services));

            Should.Throw<Exception>(() => _ = factory.Server);

            logs!.Lines.Single().ShouldContain(setting);
            File.Exists(dbPath).ShouldBeFalse("a refused start must write nothing");
        }
        finally
        {
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }
}
