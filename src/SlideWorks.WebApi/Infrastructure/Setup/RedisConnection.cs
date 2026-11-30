using StackExchange.Redis;

namespace SlideWorks.WebApi.Infrastructure.Setup;

// The one ConnectionMultiplexer of the process, to the Redis SLIDEWORKS_REDIS_CONNECTION names. A Redis that is down is
// retried in the background (AbortOnConnectFail = false); StartupChecks decides whether that is allowed at startup.
//
// Prefix is the connection string's channelPrefix, default "slideworks". Redis keys start with it. The connection itself
// carries the ChannelPrefix "<Prefix>:signalr:", so every pub/sub channel on it, the SignalR backplane's and any other,
// is kept apart from another app or test on the same server: callers name channels without a prefix of their own.
public sealed class RedisConnection(IConfiguration configuration) : IAsyncDisposable
{
    public const string DEFAULT_PREFIX = "slideworks";

    private readonly Lazy<Parsed> _parsed = new(() => Parse(configuration[StorageSettings.REDIS_CONNECTION]));

    private Lazy<Task<ConnectionMultiplexer>>? _connection;

    private Lazy<Task<ConnectionMultiplexer>> Connection
        => LazyInitializer.EnsureInitialized(ref _connection, () => new Lazy<Task<ConnectionMultiplexer>>(() => ConnectionMultiplexer.ConnectAsync(_parsed.Value.Options)));

    public string Prefix => _parsed.Value.Prefix;

    public Task<ConnectionMultiplexer> ConnectAsync() => Connection.Value;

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
    }

    private static Parsed Parse(string? connection)
    {
        var options = ConfigurationOptions.Parse(connection ?? throw new InvalidOperationException($"{StorageSettings.REDIS_CONNECTION} is not set."));
        var prefix = options.ChannelPrefix is { IsNullOrEmpty: false } named ? named.ToString() : DEFAULT_PREFIX;
        options.AbortOnConnectFail = false;
        options.ChannelPrefix = RedisChannel.Literal($"{prefix}:signalr:");
        return new Parsed(options, prefix);
    }

    private sealed record Parsed(ConfigurationOptions Options, string Prefix);
}
