using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using SlideWorks.WebApi.Realtime;

namespace SlideWorks.WebApi.Tests.Support.Storage;

// Two app hosts, A and B, as two pods would be: one Postgres database, one Redis channel prefix and one blob database
// between them, each with its own data folder and the same render token key. They start at the same moment, so a cold
// start on an empty database races as two pods starting together do. Always runs on Postgres and Redis, whatever tier the
// run is on.
//
// Each instance exposes what ApiTestFixture does: signed-in clients as a TestUser, the hub for HubReceiver (pass Factory),
// and Services.
public sealed class TwoInstances : IAsyncDisposable
{
    private const string RENDER_TOKEN_KEY = "two-instances-render-token-key-0123456789";

    private readonly string _database;

    private TwoInstances(string database, Instance a, Instance b)
    {
        _database = database;
        A = a;
        B = b;
    }

    public Instance A { get; }

    public Instance B { get; }

    // emptyDatabase: nothing is migrated yet, so both hosts' first start applies the migrations at once.
    public static async Task<TwoInstances> StartAsync(
        FakeTimeProvider clock,
        bool emptyDatabase = false,
        Dictionary<string, string?>? extraConfig = null,
        Action<IServiceCollection>? configureServices = null,
        bool separateContentRoots = false,
        Func<IReadOnlyDictionary<string, string?>>? hostConfig = null)
    {
        var database = emptyDatabase ? TestDb.CreateEmpty() : TestDb.Clone();
        var shared = TestDb.SharedSettings(database, redis: true);
        IReadOnlyDictionary<string, string?> ConfigFor() => new Dictionary<string, string?>(shared) { ["RenderTokens:Key"] = RENDER_TOKEN_KEY };
        // hostConfig is called once for each host, for settings two hosts can't share, such as a port.
        Dictionary<string, string?>? ExtraFor()
        {
            if (hostConfig is null)
            {
                return extraConfig;
            }
            var config = new Dictionary<string, string?>(extraConfig ?? []);
            foreach (var (key, value) in hostConfig())
            {
                config[key] = value;
            }
            return config;
        }
        var a = new Instance(clock, ConfigFor(), ExtraFor(), configureServices, separateContentRoots);
        var b = new Instance(clock, ConfigFor(), ExtraFor(), configureServices, separateContentRoots);
        var instances = new TwoInstances(database, a, b);
        try
        {
            await Task.WhenAll(Task.Run(a.Start), Task.Run(b.Start));
        }
        catch
        {
            await instances.DisposeAsync();
            throw;
        }
        return instances;
    }

    public async ValueTask DisposeAsync()
    {
        await A.DisposeAsync();
        await B.DisposeAsync();
        TestDb.Drop(_database);
    }

    public sealed class Instance : IAsyncDisposable
    {
        private readonly string _folder = Path.Combine(Path.GetTempPath(), $"slide-works-pod-{Guid.NewGuid():N}");
        private readonly string _dbPath;

        internal Instance(FakeTimeProvider clock, IReadOnlyDictionary<string, string?> storage, Dictionary<string, string?>? extraConfig, Action<IServiceCollection>? configureServices, bool separateContentRoot)
        {
            Directory.CreateDirectory(_folder);
            _dbPath = Path.Combine(_folder, "slide-works.db");
            var contentRoot = separateContentRoot ? Directory.CreateDirectory(Path.Combine(_folder, "content")).FullName : null;
            Factory = TestAppFactory.Create(_dbPath, clock, extraConfig, configureServices: configureServices, storage: storage, contentRoot: contentRoot);
        }

        public WebApplicationFactory<ApiMarker> Factory { get; }

        public IServiceProvider Services => Factory.Services;

        // Where HubReceiver connects: the hub of this instance.
        public Uri HubUrl => new(Factory.Server.BaseAddress, DeckHub.PATH);

        // A client for a person (or Anonymous) on this instance, as ApiTestFixture.ClientFor gives. The caller disposes it.
        public HttpClient ClientFor(TestUser user)
        {
            var client = Factory.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });
            client.DefaultRequestHeaders.Add("Origin", TestAppFactory.PUBLIC_URL);
            if (!user.IsAnonymous)
            {
                client.DefaultRequestHeaders.Add(TestAuthScheme.HEADER, user.Email);
            }
            return client;
        }

        public void Start() => _ = Factory.Server;

        public async ValueTask DisposeAsync()
        {
            await Factory.DisposeAsync();
            TestAppFactory.DeleteDatabase(_dbPath);
            Directory.Delete(_folder, recursive: true);
        }
    }
}
