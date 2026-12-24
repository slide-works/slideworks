using System.Net;
using System.Net.Sockets;
using Microsoft.AspNetCore.Connections;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using ModelContextProtocol.Client;
using SlideWorks.WebApi;
using SlideWorks.WebApi.Features.Images;
using SlideWorks.WebApi.Features.Previews;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Infrastructure.Identity.Password;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.AcceptanceTests.ScaleOut;

// Two pods of the real BFF on real Kestrel ports, serving the built SPA bundle, as a two-instance install runs them: one Postgres
// database, one Redis channel prefix and the Postgres blob store (SLIDEWORKS_BLOB_DB_CONNECTION on the same database)
// between them. Each pod has its own data folder, and both have the same render token key and the same review account
// (SLIDEWORKS_TEST_USER_EMAIL and _PASSWORD). There is no affinity anywhere: a browser opens its own origin, and what one pod
// does the other sees only through the database and Redis.
//
// SLIDEWORKS_PUBLIC_URL must be known before the host builds (PublicUrls reads it at startup, the cross-site write guard, links
// and the MCP resource agree with the browser's address), so Kestrel cannot bind port 0 and report it afterwards. Each pod
// picks a free port, never one another pod here holds, and starts on it; if something else took the port in between,
// Kestrel fails to bind and the pod starts again on a new port, so the pick is never trusted without the bind.
// SLIDEWORKS_JOIN_URL names the same port as localhost. Server previews are off unless a journey asks for them, and a journey
// may add test services to pod B.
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

    public static async Task<TwoPodApp> StartAsync(bool serverPreviews = false, Action<IServiceCollection>? servicesOfB = null)
    {
        var database = TestDb.Clone();
        var shared = TestDb.SharedSettings(database, redis: true, serverPreviews
            ? new Dictionary<string, string?> { [ServerPreviews.SETTING] = "true" }
            : null);
        var a = new Pod(shared);
        var b = new Pod(shared, servicesOfB);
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
        private const int BIND_ATTEMPTS = 8;

        private static readonly HashSet<int> HELD_PORTS = [];

        private readonly string _dataPath = Directory.CreateTempSubdirectory("slide-works-two-pod-data-").FullName;
        private readonly IReadOnlyDictionary<string, string?> _shared;
        private readonly Action<IServiceCollection>? _services;
        private WebApplicationFactory<ApiMarker>? _factory;

        internal Pod(IReadOnlyDictionary<string, string?> shared, Action<IServiceCollection>? services = null)
        {
            _shared = shared;
            _services = services;
        }

        public string BaseUrl { get; private set; } = string.Empty;

        // The same server under localhost: the join host, a different origin from BaseUrl.
        public string JoinUrl { get; private set; } = string.Empty;

        public IServiceProvider Services => _factory.ShouldNotBeNull().Services;

        public void Start()
        {
            for (var attempt = 1; attempt <= BIND_ATTEMPTS; attempt++)
            {
                var port = TakePort();
                try
                {
                    StartOn(port);
                    break;
                }
                catch (Exception e) when (attempt < BIND_ATTEMPTS && IsPortTaken(e))
                {
                    _factory?.Dispose();
                    _factory = null;
                }
            }
            var webRoot = Services.GetRequiredService<IWebHostEnvironment>().WebRootPath;
            File.Exists(Path.Combine(webRoot ?? string.Empty, "index.html")).ShouldBeTrue(
                "The SPA bundle is missing. Build the client first: cd src/SlideWorks.Client && pnpm install && pnpm run build "
                + "(it emits into src/SlideWorks.WebApi/wwwroot).");
        }

        private void StartOn(int port)
        {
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
                    config.AddInMemoryCollection(_shared);
                });
                builder.ConfigureTestServices(TestAuthScheme.AddTo);
                if (_services != null)
                {
                    builder.ConfigureTestServices(_services);
                }
            });
            _factory.UseKestrel(options => options.Listen(IPAddress.Loopback, port));
            _factory.StartServer();
        }

        // An agent's MCP session on this pod as the test person: the token comes from the seams an OAuth flow ends in, as
        // AgentSeed does for the single acceptance host. The caller disposes it.
        public async Task<McpClient> ConnectAgentAsync(TestUser person) => await AgentSeed.ConnectAsync(person, Services);

        public async ValueTask DisposeAsync()
        {
            try
            {
                if (_factory != null)
                {
                    await _factory.DisposeAsync();
                }
            }
            finally
            {
                if (Directory.Exists(_dataPath))
                {
                    Directory.Delete(_dataPath, recursive: true);
                }
            }
        }

        // A port the OS has free and no pod in this process has been given: bind port 0, read what the OS picked, release it
        // for Kestrel to take. The bind in Start is the check; a port taken in the gap is retried.
        private static int TakePort()
        {
            while (true)
            {
                using var listener = new TcpListener(IPAddress.Loopback, 0);
                listener.Start();
                var port = ((IPEndPoint)listener.LocalEndpoint).Port;
                lock (HELD_PORTS)
                {
                    if (HELD_PORTS.Add(port))
                    {
                        return port;
                    }
                }
            }
        }

        private static bool IsPortTaken(Exception exception)
        {
            for (var e = exception; e != null; e = e.InnerException)
            {
                if (e is AddressInUseException || e is SocketException { SocketErrorCode: SocketError.AddressAlreadyInUse })
                {
                    return true;
                }
            }
            return false;
        }
    }
}
