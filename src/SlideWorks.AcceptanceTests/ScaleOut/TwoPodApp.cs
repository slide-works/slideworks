using System.Net;
using System.Net.Sockets;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using ModelContextProtocol.Client;
using SlideWorks.WebApi;
using SlideWorks.WebApi.Features.Images;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Infrastructure.Identity.Password;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.AcceptanceTests.ScaleOut;

// Two pods of the real BFF on real Kestrel ports, serving the built SPA bundle, as the Agoda install runs them: one Postgres
// database, one Redis channel prefix and the Postgres blob store (SLIDEWORKS_BLOB_DB_CONNECTION on the same database)
// between them. Each pod has its own data folder, and both have the same render token key and the same review account
// (SLIDEWORKS_TEST_USER_EMAIL and _PASSWORD). There is no affinity anywhere: a browser opens its own origin, and what one pod
// does the other sees only through the database and Redis.
//
// Each pod reserves its port before it starts, so SLIDEWORKS_PUBLIC_URL names it (the cross-site write guard, links and the
// MCP resource agree with the browser's address), and SLIDEWORKS_JOIN_URL names the same port as localhost.
public sealed class TwoPodApp : IAsyncDisposable
{
    public const string REVIEW_EMAIL = "review@example.com";

    public const string REVIEW_PASSWORD = "two-pod-review-password";

    private const string RENDER_TOKEN_KEY = "two-pod-render-token-key-0123456789abcdef";

    private readonly string _database;

    private TwoPodApp(string database, Pod a, Pod b)
    {
        _database = database;
        A = a;
        B = b;
    }

    public Pod A { get; }

    public Pod B { get; }

    public static async Task<TwoPodApp> StartAsync()
    {
        var database = TestDb.Clone();
        var shared = TestDb.SharedSettings(database, redis: true);
        var a = new Pod(shared);
        var b = new Pod(shared);
        var pods = new TwoPodApp(database, a, b);
        try
        {
            await Task.WhenAll(Task.Run(a.Start), Task.Run(b.Start));
        }
        catch
        {
            await pods.DisposeAsync();
            throw;
        }
        return pods;
    }

    public async ValueTask DisposeAsync()
    {
        try
        {
            await A.DisposeAsync();
        }
        finally
        {
            try
            {
                await B.DisposeAsync();
            }
            finally
            {
                TestDb.Drop(_database);
            }
        }
    }

    public sealed class Pod : IAsyncDisposable
    {
        private readonly string _dataPath = Directory.CreateTempSubdirectory("slide-works-two-pod-data-").FullName;
        private readonly WebApplicationFactory<ApiMarker> _factory;

        internal Pod(IReadOnlyDictionary<string, string?> shared)
        {
            var port = FreePort();
            BaseUrl = $"http://127.0.0.1:{port}";
            JoinUrl = $"http://localhost:{port}";
            _factory = new WebApplicationFactory<ApiMarker>().WithWebHostBuilder(builder =>
            {
                builder.ConfigureAppConfiguration((_, config) =>
                {
                    config.AddInMemoryCollection(new Dictionary<string, string?>
                    {
                        [ImageStore.DATA_PATH_SETTING] = _dataPath,
                        ["SLIDEWORKS_PUBLIC_URL"] = BaseUrl,
                        ["SLIDEWORKS_JOIN_URL"] = JoinUrl,
                        [IUserDirectory.ADMIN_EMAIL_SETTING] = TestUser.Ada.Email,
                        ["RenderTokens:Key"] = RENDER_TOKEN_KEY,
                        [TestAccountSettings.EMAIL_KEY] = REVIEW_EMAIL,
                        [TestAccountSettings.PASSWORD_KEY] = REVIEW_PASSWORD,
                    });
                    config.AddInMemoryCollection(shared);
                });
                builder.ConfigureTestServices(TestAuthScheme.AddTo);
            });
            _factory.UseKestrel(options => options.Listen(IPAddress.Loopback, port));
        }

        public string BaseUrl { get; }

        // The same server under localhost: the join host, a different origin from BaseUrl.
        public string JoinUrl { get; }

        public IServiceProvider Services => _factory.Services;

        public void Start()
        {
            _factory.StartServer();
            var webRoot = _factory.Services.GetRequiredService<IWebHostEnvironment>().WebRootPath;
            File.Exists(Path.Combine(webRoot ?? string.Empty, "index.html")).ShouldBeTrue(
                "The SPA bundle is missing. Build the client first: cd src/SlideWorks.Client && pnpm install && pnpm run build "
                + "(it emits into src/SlideWorks.WebApi/wwwroot).");
        }

        // An agent's MCP session on this pod as the test person: the token comes from the seams an OAuth flow ends in, as
        // AgentSeed does for the single acceptance host. The caller disposes it.
        public async Task<McpClient> ConnectAgentAsync(TestUser person) => await AgentSeed.ConnectAsync(person, Services);

        public async ValueTask DisposeAsync()
        {
            try
            {
                await _factory.DisposeAsync();
            }
            finally
            {
                if (Directory.Exists(_dataPath))
                {
                    Directory.Delete(_dataPath, recursive: true);
                }
            }
        }

        private static int FreePort()
        {
            using var listener = new TcpListener(IPAddress.Loopback, 0);
            listener.Start();
            return ((IPEndPoint)listener.LocalEndpoint).Port;
        }
    }
}
