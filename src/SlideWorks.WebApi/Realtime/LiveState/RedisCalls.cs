using SlideWorks.WebApi.Infrastructure.Setup;
using StackExchange.Redis;

namespace SlideWorks.WebApi.Realtime.LiveState;

// The one way a live-state implementation talks to Redis: on the shared connection, under "<channelPrefix>:live:", with every
// Redis failure (down, disconnected, a command past its 5 s timeout) turned into LiveUnavailableException (C5).
public sealed class RedisCalls(RedisConnection connection)
{
    public string KeyOf(string key) => $"{connection.ChannelPrefix}:live:{key}";

    public async Task<T> RunAsync<T>(Func<IDatabase, Task<T>> call)
    {
        try
        {
            var multiplexer = await connection.ConnectAsync();
            return await call(multiplexer.GetDatabase());
        }
        catch (Exception e) when (e is RedisException or TimeoutException)
        {
            throw new LiveUnavailableException($"Redis did not answer: {e.Message}", e);
        }
    }

    public async Task RunAsync(Func<IDatabase, Task> call)
        => await RunAsync(async database =>
        {
            await call(database);
            return true;
        });

    public async Task<T> RunOnSubscriberAsync<T>(Func<ISubscriber, Task<T>> call)
    {
        try
        {
            var multiplexer = await connection.ConnectAsync();
            return await call(multiplexer.GetSubscriber());
        }
        catch (Exception e) when (e is RedisException or TimeoutException)
        {
            throw new LiveUnavailableException($"Redis did not answer: {e.Message}", e);
        }
    }
}
