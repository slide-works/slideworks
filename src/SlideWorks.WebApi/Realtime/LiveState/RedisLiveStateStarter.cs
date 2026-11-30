using SlideWorks.WebApi.Infrastructure.Setup;

namespace SlideWorks.WebApi.Realtime.LiveState;

// Starts the Redis parts that run for the life of the process, when Redis is set: the pod heartbeat and the signal
// subscription. With no Redis there is nothing to start.
public sealed class RedisLiveStateStarter(IConfiguration configuration, IServiceProvider services) : IHostedService
{
    private IReadOnlyList<IHostedService> _started = [];

    public async Task StartAsync(CancellationToken cancellationToken)
    {
        if (!StorageSettings.UsesRedis(configuration))
        {
            return;
        }
        var parts = new IHostedService[] { services.GetRequiredService<RedisLivePods>(), services.GetRequiredService<RedisPodSignals>() };
        foreach (var part in parts)
        {
            await part.StartAsync(cancellationToken);
        }
        _started = parts;
    }

    public async Task StopAsync(CancellationToken cancellationToken)
    {
        foreach (var part in _started)
        {
            await part.StopAsync(cancellationToken);
        }
    }
}
