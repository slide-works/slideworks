using System.Globalization;
using System.Net;
using System.Net.Sockets;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using SlideWorks.AcceptanceTests.Support;
using SlideWorks.WebApi;
using SlideWorks.WebApi.Features.Images;
using SlideWorks.WebApi.Features.TeamDirectory;
using SlideWorks.WebApi.Features.TranslationEngine;
using SlideWorks.WebApi.Features.TranslationEngine.OpenRouter;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.AcceptanceTests;

// Starts the real BFF once for the whole run, on a real Kestrel port a browser can reach: the production Program.cs,
// the production DI and the SPA bundle that `pnpm run build` emitted into SlideWorks.WebApi/wwwroot. Only the database
// file and the data folder (where uploaded images go) are the run's own, both deleted when the run ends. The test
// sign-in scheme is added so SignIn.AsAsync can sign a browser in as a TestUser, and SLIDEWORKS_ADMIN_EMAIL is Ada's, so
// she is the admin from her first sign-in.
// Browsers and the SPA never see a fake.
//
// The port is reserved before the host starts, so SLIDEWORKS_PUBLIC_URL can name it: links, OAuth metadata, the MCP
// resource and the cross-site write guard then all agree with the address the browser uses, even outside a request.
// SLIDEWORKS_JOIN_URL names the same port as localhost, which gives the run a join host that is not the app's host.
//
// Two timing seams are in place for every journey and do nothing until a journey uses them: Clock is the app's
// TimeProvider (the real clock until a journey steps it), and Hubs is a hub filter that only records open connections
// until a journey calls AbortAll. The app is shared, so a journey that steps the clock calls ResetSeams in its TearDown.
//
// The translation models are two test models in config, hy-mt2-1.8b (the default) and translategemma-4b, each with en,
// th and ja only, whose translation-models client reaches Llama, a FakeLlamaServer, instead of a llama-server. Unscripted,
// Llama answers every model as up with "{text} [{to}]"; a journey that scripts it calls ResetSeams in its TearDown too.
// OpenRouter is a FakeOpenRouter behind the named openrouter client, with the key sk-or-v1-acceptance set: unscripted, the
// key has no limit, the model list is its default and a chat call echoes "{text} [{to}]". ResetSeams resets it too.
[SetUpFixture]
public class AcceptanceApp
{
    // Null until StartApp gets that far: a start that fails part way still has StopApp clean up what it made.
    private string? _dbPath;
    private string? _dataPath;
    private WebApplicationFactory<ApiMarker>? _factory;

    public static string BaseUrl { get; private set; } = null!;

    // The join host: the same server under localhost, which is a different origin from BaseUrl.
    public static string JoinUrl { get; private set; } = null!;

    // The local SCIM listener's base URL, on a free loopback port of the run's own; see ScimClient.
    public static string DirectoryUrl { get; private set; } = null!;

    // The running app's container, for the seams an OAuth flow ends in (see AgentSeed) and for a journey that steps the
    // clock to clear the rate-limit windows it opened (see TimingSeamJourneyTests). Never for the database.
    public static IServiceProvider Services { get; private set; } = null!;

    // The app's TimeProvider. A journey steps it to reach an expiry or a rate-limit window without waiting.
    public static StepClock Clock { get; } = new();

    // Every open hub connection, so a journey can abort them from the server and watch the client reconnect.
    public static HubAborts Hubs { get; } = new();

    // Every translation model's llama-server: scripted per host (llm-hymt2.test, llm-translategemma.test).
    public static FakeLlamaServer Llama { get; } = new();

    // OpenRouter, behind the named openrouter client: the key check, the model list and chat calls, scripted per model.
    public static FakeOpenRouter OpenRouter { get; } = new();

    // What browsers under test may not reach: everything outside this machine.
    public static OutsideProxy Outside { get; } = new();

    // Puts the seams back as they were before a journey stepped or scripted them: the clock, and the scripts, holds
    // and recorded requests of Llama and OpenRouter. Call it from the TearDown of any journey that does.
    // HubAborts has nothing to reset: it only
    // records until AbortAll is called. It does not undo what the app kept while the clock was stepped: a rate-limit
    // window opened ahead of the real clock stays until the real clock reaches its end, and every journey calls from
    // 127.0.0.1. A journey that steps the clock across a rate-limited endpoint clears those windows before it calls this,
    // as TimingSeamJourneyTests' TearDown does.
    public static void ResetSeams()
    {
        Clock.Reset();
        Llama.Reset();
        OpenRouter.Reset();
    }

    [OneTimeSetUp]
    public void StartApp()
    {
        Outside.Start();
        _dbPath = Path.Combine(Path.GetTempPath(), $"slide-works-acceptance-{Guid.NewGuid():N}.db");
        _dataPath = Directory.CreateTempSubdirectory("slide-works-acceptance-data-").FullName;
        var port = FreePort();
        BaseUrl = $"http://127.0.0.1:{port}";
        JoinUrl = $"http://localhost:{port}";
        var directoryPort = FreePort();
        DirectoryUrl = $"http://127.0.0.1:{directoryPort}/scim/v2";
        _factory = new WebApplicationFactory<ApiMarker>().WithWebHostBuilder(builder =>
        {
            builder.ConfigureAppConfiguration((_, config) =>
                config.AddInMemoryCollection(new Dictionary<string, string?>
                {
                    ["SLIDEWORKS_DB_PATH"] = _dbPath,
                    [ImageStore.DATA_PATH_SETTING] = _dataPath,
                    [DirectorySettings.PORT] = directoryPort.ToString(CultureInfo.InvariantCulture),
                    ["SLIDEWORKS_PUBLIC_URL"] = BaseUrl,
                    // The same server under a second host name, so the join host is a different origin from the app's.
                    ["SLIDEWORKS_JOIN_URL"] = JoinUrl,
                    [IUserDirectory.ADMIN_EMAIL_SETTING] = TestUser.Ada.Email,
                    [OpenRouterSettings.CONFIG_KEY] = "sk-or-v1-acceptance",
                    ["Translation:DefaultModel"] = "hy-mt2-1.8b",
                    ["Translation:Models:0:Id"] = "hy-mt2-1.8b",
                    ["Translation:Models:0:DisplayName"] = "Hy-MT2 1.8B",
                    ["Translation:Models:0:Endpoint"] = "http://llm-hymt2.test",
                    ["Translation:Models:0:Adapter"] = "HyMt2",
                    ["Translation:Models:0:Languages:0"] = "en",
                    ["Translation:Models:0:Languages:1"] = "th",
                    ["Translation:Models:0:Languages:2"] = "ja",
                    ["Translation:Models:0:TimeoutMs"] = "4000",
                    ["Translation:Models:0:Parallel"] = "2",
                    ["Translation:Models:1:Id"] = "translategemma-4b",
                    ["Translation:Models:1:DisplayName"] = "TranslateGemma 4B",
                    ["Translation:Models:1:Endpoint"] = "http://llm-translategemma.test",
                    ["Translation:Models:1:Adapter"] = "TranslateGemma",
                    ["Translation:Models:1:Languages:0"] = "en",
                    ["Translation:Models:1:Languages:1"] = "th",
                    ["Translation:Models:1:Languages:2"] = "ja",
                    ["Translation:Models:1:TimeoutMs"] = "6000",
                    ["Translation:Models:1:Parallel"] = "1",
                }));
            builder.ConfigureTestServices(services =>
            {
                TestAuthScheme.AddTo(services);
                services.Replace(ServiceDescriptor.Singleton<TimeProvider>(Clock));
                services.Configure<HubOptions>(options => options.AddFilter(Hubs));
                services.AddHttpClient(TranslationHttp.CLIENT_NAME).ConfigurePrimaryHttpMessageHandler(() => Llama);
                services.AddHttpClient(OpenRouterHttp.CLIENT_NAME).ConfigurePrimaryHttpMessageHandler(() => OpenRouter);
            });
        });
        _factory.UseKestrel(options => options.Listen(IPAddress.Loopback, port));
        _factory.StartServer();
        Services = _factory.Services;

        AssertBundleIsBuilt(_factory);
    }

    // NUnit runs this even when StartApp threw, so each step allows for what was never made, and the files go even if
    // the host fails to stop.
    [OneTimeTearDown]
    public void StopApp()
    {
        try
        {
            _factory?.Dispose();
            // What the last test's browser sent as it closed.
            Outside.Take().ShouldBeEmpty("The last browser test tried to reach an address outside this machine.");
        }
        finally
        {
            Outside.Dispose();
            if (_dbPath != null)
            {
                foreach (var suffix in new[] { "", "-shm", "-wal" })
                {
                    File.Delete(_dbPath + suffix);
                }
            }
            if (_dataPath != null && Directory.Exists(_dataPath))
            {
                Directory.Delete(_dataPath, recursive: true);
            }
        }
    }

    // A port nothing is listening on: bind port 0, read what the OS picked, and let it go for Kestrel to take.
    private static int FreePort()
    {
        using var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        return ((IPEndPoint)listener.LocalEndpoint).Port;
    }

    // The tests drive the shipped bundle, not a dev server, so it has to exist first.
    private static void AssertBundleIsBuilt(WebApplicationFactory<ApiMarker> factory)
    {
        var webRoot = factory.Services.GetRequiredService<IWebHostEnvironment>().WebRootPath;
        File.Exists(Path.Combine(webRoot ?? string.Empty, "index.html")).ShouldBeTrue(
            "The SPA bundle is missing. Build the client first: cd src/SlideWorks.Client && pnpm install && pnpm run build "
            + "(it emits into src/SlideWorks.WebApi/wwwroot).");
    }
}
