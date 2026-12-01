using Testcontainers.Redis;

namespace SlideWorks.WebApi.Tests.Support.Storage;

// The Redis server every test host shares. SLIDEWORKS_TEST_REDIS_URL (host:port of a long-lived server) wins; otherwise one
// redis:7.4 container is started and reused across runs. Hosts keep apart by channel prefix (ScenarioConnectionString).
public static class RedisServer
{
    public const string SETTING = "SLIDEWORKS_TEST_REDIS_URL";

    private static readonly Lazy<string> Server = new(() => Task.Run(StartAsync).GetAwaiter().GetResult());

    // The server alone (host:port), for a test that reads or writes keys itself.
    public static string ConnectionString => Server.Value;

    // A SLIDEWORKS_REDIS_CONNECTION value of its own: every key and channel starts with a fresh prefix.
    public static string ScenarioConnectionString() => $"{ConnectionString},channelPrefix=slideworks-test-{Guid.NewGuid():N}";

    private static async Task<string> StartAsync()
    {
        var configured = Environment.GetEnvironmentVariable(SETTING);
        if (!string.IsNullOrWhiteSpace(configured))
        {
            return configured;
        }
        var container = new RedisBuilder("redis:7.4")
            .WithReuse(true)
            .WithLabel("slideworks-tests", "redis-7.4")
            .Build();
        await container.StartAsync();
        return container.GetConnectionString();
    }
}
