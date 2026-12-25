using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Time.Testing;
using SlideWorks.WebApi.Infrastructure.Setup;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;
using Previews = SlideWorks.WebApi.Features.Previews.ServerPreviews;

namespace SlideWorks.WebApi.Tests.ServerPreviews;

public class ServerPreviewsSettingTests
{
    private const string LINE = "Server previews: on. This server draws previews and pictures for agents.";

    [TestCase("yes")]
    [TestCase("1")]
    [TestCase("on")]
    public void Startup_WhenSettingIsNotABoolean_ShouldRefuse(string value)
    {
        CapturingLoggerProvider logs = null!;
        var path = TestAppFactory.NewDatabasePath();
        using var host = TestAppFactory.Create(path, new FakeTimeProvider(), new() { [Previews.SETTING] = value },
            configureServices: services => logs = CapturingLoggerProvider.Replace<StartupChecks.IRefusals>(services));
        try
        {
            var refusal = Should.Throw<Exception>(() => host.Server);

            refusal.GetBaseException().Message.ShouldBe("SLIDEWORKS_SERVER_PREVIEWS must be true or false.");
            logs.Lines.ShouldBe([$"{typeof(StartupChecks.IRefusals).FullName}: SLIDEWORKS_SERVER_PREVIEWS must be true or false."]);
        }
        finally
        {
            TestAppFactory.DeleteDatabase(path);
        }
    }

    [Test]
    public void Startup_WhenOnWithoutPostgres_ShouldRefuse()
    {
        var path = TestAppFactory.NewDatabasePath();
        using var host = TestAppFactory.Create(path, new FakeTimeProvider(), new() { [Previews.SETTING] = "true" },
            storage: new Dictionary<string, string?>());
        try
        {
            var refusal = Should.Throw<Exception>(() => host.Server);

            refusal.GetBaseException().Message.ShouldBe("SLIDEWORKS_SERVER_PREVIEWS needs SLIDEWORKS_DB_CONNECTION: the drawing queue is a Postgres table.");
            File.Exists(path).ShouldBeFalse();
        }
        finally
        {
            TestAppFactory.DeleteDatabase(path);
        }
    }

    [TestCase(null)]
    [TestCase("")]
    [TestCase("   ")]
    [TestCase("false")]
    [TestCase("FALSE")]
    public void Startup_WhenEmpty_ShouldBeOffAndLogNothing(string? value)
    {
        CapturingLoggerProvider logs = null!;
        var path = TestAppFactory.NewDatabasePath();
        using var host = TestAppFactory.Create(path, new FakeTimeProvider(), new() { [Previews.SETTING] = value },
            configureServices: services => logs = CapturingLoggerProvider.Replace<Previews>(services));
        try
        {
            _ = host.Server;
            // Shows the collector is the logger the line would have gone to.
            host.Services.GetRequiredService<ILogger<Previews>>().LogInformation("marker");

            host.Services.GetRequiredService<Previews>().On.ShouldBeFalse();
            logs.Lines.ShouldBe([$"{typeof(Previews).FullName}: marker"]);
        }
        finally
        {
            TestAppFactory.DeleteDatabase(path);
        }
    }

    [TestCase("true")]
    [TestCase("True")]
    [NeedsPostgres]
    public void Startup_WhenOnWithPostgres_ShouldLogOneLine(string value)
    {
        CapturingLoggerProvider logs = null!;
        var path = TestAppFactory.NewDatabasePath();
        using var host = TestAppFactory.Create(path, new FakeTimeProvider(), new() { [Previews.SETTING] = value },
            configureServices: services => logs = CapturingLoggerProvider.Replace<Previews>(services));
        try
        {
            _ = host.Server;

            host.Services.GetRequiredService<Previews>().On.ShouldBeTrue();
            logs.Lines.ShouldBe([$"{typeof(Previews).FullName}: {LINE}"]);
        }
        finally
        {
            TestAppFactory.DeleteDatabase(path);
        }
    }
}
