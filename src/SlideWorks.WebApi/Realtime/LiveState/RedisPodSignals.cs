using System.Text.Json;
using StackExchange.Redis;

namespace SlideWorks.WebApi.Realtime.LiveState;

// IPodSignals on Redis pub/sub. The channel is "<channelPrefix>:live:signals", written out in full as a literal: the shared
// connection carries no ChannelPrefix of its own (the backplane has its own). StartAsync subscribes at host start, so a pod hears every signal
// published after it is up. A signal is published to Redis first and delivered to local handlers only once that succeeds (a failed publish runs nothing, C5); the echo of this pod's own publish is ignored.
public sealed class RedisPodSignals(RedisCalls redis, ILivePods pods, PodSignalHandlers handlers, ILogger<RedisPodSignals> logger) : IPodSignals, IHostedService
{
    public string ChannelName => redis.KeyOf("signals");

    private RedisChannel Channel => RedisChannel.Literal(ChannelName);

    public IDisposable Subscribe<T>(Func<T, Task> handler) where T : class => handlers.Add(handler);

    public async Task PublishAsync<T>(T signal) where T : class
    {
        var envelope = new Envelope(pods.Id, typeof(T).FullName!, LiveJson.ToElement(signal));
        await redis.RunOnSubscriberAsync(subscriber => subscriber.PublishAsync(Channel, LiveJson.Serialize(envelope)));
        await handlers.DeliverAsync(typeof(T), signal);
    }

    public Task StartAsync(CancellationToken cancellationToken)
        => redis.RunOnSubscriberAsync(async subscriber =>
        {
            var queue = await subscriber.SubscribeAsync(Channel);
            queue.OnMessage(message => ReceiveAsync(message.Message.ToString()));
            return true;
        });

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;

    private async Task ReceiveAsync(string message)
    {
        try
        {
            var envelope = LiveJson.Deserialize<Envelope>(message);
            if (envelope.Origin == pods.Id || handlers.TypeNamed(envelope.Type) is not { } type)
            {
                return;
            }
            await handlers.DeliverAsync(type, LiveJson.FromElement(envelope.Payload, type)!);
        }
        catch (JsonException e)
        {
            logger.LogWarning(e, "A pod signal could not be read and was dropped.");
        }
    }

    private sealed record Envelope(string Origin, string Type, JsonElement Payload);
}
