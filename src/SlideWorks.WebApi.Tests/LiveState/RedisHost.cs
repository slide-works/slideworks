using Microsoft.Extensions.Configuration;
using SlideWorks.WebApi.Infrastructure.Setup;
using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.LiveState;

// A Redis connection of a test's own, as one pod would hold it, on the shared server under a fresh channel prefix. Pass
// another host's ConnectionString to make a second pod on the same prefix.
public sealed class RedisHost : IAsyncDisposable
{
    private readonly RedisConnection _connection;

    public RedisHost(string? connectionString = null)
    {
        ConnectionString = connectionString ?? RedisServer.ScenarioConnectionString();
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { [StorageSettings.REDIS_CONNECTION] = ConnectionString }).Build();
        _connection = new RedisConnection(configuration);
        Calls = new RedisCalls(_connection);
    }

    public string ConnectionString { get; }

    public RedisCalls Calls { get; }

    public string Prefix => _connection.ChannelPrefix;

    public ValueTask DisposeAsync() => _connection.DisposeAsync();
}
