using StackExchange.Redis;

namespace SlideWorks.WebApi.Infrastructure.Setup;

// The process's connections to the Redis SLIDEWORKS_REDIS_CONNECTION names. A Redis that is down is retried in the
// background (AbortOnConnectFail = false); StartupChecks decides whether that is allowed at startup.
//
// ChannelPrefix is the connection string's channelPrefix, default "slideworks". Redis keys and live channels
// ("<ChannelPrefix>:live:...", C5) start with it, and their users build the names themselves. The shared multiplexer
// (ConnectAsync) carries NO ChannelPrefix of its own, so a channel is exactly the name its caller gives. SignalR's backplane
// reads no prefix from RedisOptions when it is handed a connection (RedisHubLifetimeManager names its channels from the hub
// type alone), so it gets its own multiplexer (ConnectBackplaneAsync) whose ChannelPrefix is "<ChannelPrefix>:signalr:".
public sealed class RedisConnection(IConfiguration configuration) : IAsyncDisposable
{
    public const string DEFAULT_PREFIX = "slideworks";

    private readonly Lazy<Parsed> _parsed = new(() => Parse(configuration[StorageSettings.REDIS_CONNECTION]));

    private Lazy<Task<ConnectionMultiplexer>>? _connection;
    private Lazy<Task<ConnectionMultiplexer>>? _backplane;

    private Lazy<Task<ConnectionMultiplexer>> Connection
        => LazyInitializer.EnsureInitialized(ref _connection, () => new Lazy<Task<ConnectionMultiplexer>>(() => ConnectionMultiplexer.ConnectAsync(_parsed.Value.Shared)));

    private Lazy<Task<ConnectionMultiplexer>> Backplane
        => LazyInitializer.EnsureInitialized(ref _backplane, () => new Lazy<Task<ConnectionMultiplexer>>(() => ConnectionMultiplexer.ConnectAsync(_parsed.Value.Backplane)));

    public string ChannelPrefix => _parsed.Value.Prefix;

    public Task<ConnectionMultiplexer> ConnectAsync() => Connection.Value;

    public Task<ConnectionMultiplexer> ConnectBackplaneAsync() => Backplane.Value;

    // True when the server answers a PING within the connection's timeout.
    public async Task<bool> AnswersAsync()
    {
        var multiplexer = await ConnectAsync();
        if (!multiplexer.IsConnected)
        {
            return false;
        }
        try
        {
            await multiplexer.GetDatabase().PingAsync();
            return true;
        }
        catch (RedisException)
        {
            return false;
        }
    }

    public async ValueTask DisposeAsync()
    {
        if (Connection.IsValueCreated)
        {
            await (await Connection.Value).DisposeAsync();
        }
        if (_backplane is { IsValueCreated: true })
        {
            await (await _backplane.Value).DisposeAsync();
        }
    }

    private static Parsed Parse(string? connection)
    {
        var options = ConfigurationOptions.Parse(connection ?? throw new InvalidOperationException($"{StorageSettings.REDIS_CONNECTION} is not set."));
        var prefix = options.ChannelPrefix is { IsNullOrEmpty: false } named ? named.ToString() : DEFAULT_PREFIX;
        options.AbortOnConnectFail = false;
        var backplane = options.Clone();
        backplane.ChannelPrefix = RedisChannel.Literal($"{prefix}:signalr:");
        options.ChannelPrefix = default;
        return new Parsed(options, backplane, prefix);
    }

    private sealed record Parsed(ConfigurationOptions Shared, ConfigurationOptions Backplane, string Prefix);
}
