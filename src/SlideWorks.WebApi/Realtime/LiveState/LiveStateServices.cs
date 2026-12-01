using Microsoft.Extensions.DependencyInjection.Extensions;
using SlideWorks.WebApi.Infrastructure.Setup;

namespace SlideWorks.WebApi.Realtime.LiveState;

// Registers the five primitives (C5). The in-memory implementation serves when SLIDEWORKS_REDIS_CONNECTION is not set, the
// Redis one when it is; which, is decided when the service is resolved, from IConfiguration (C8).
public static class LiveStateServices
{
    public static IServiceCollection Add(IServiceCollection services)
    {
        services.TryAddSingleton(LiveLockTiming.Default);
        services.TryAddSingleton(LivePodsTiming.Default);
        services.AddSingleton<RedisCalls>();
        services.AddSingleton<PodSignalHandlers>();
        services.AddSingleton<InMemoryLivePods>();
        services.AddSingleton<RedisLivePods>();
        services.AddSingleton<InMemoryPodSignals>();
        services.AddSingleton<RedisPodSignals>();
        services.AddSingleton<ILiveStore>(sp => Pick<ILiveStore, InMemoryLiveStore, RedisLiveStore>(sp));
        services.AddSingleton<ILiveLocks>(sp => Pick<ILiveLocks, InMemoryLiveLocks, RedisLiveLocks>(sp));
        services.AddSingleton<ILiveSeq>(sp => Pick<ILiveSeq, InMemoryLiveSeq, RedisLiveSeq>(sp));
        services.AddSingleton<ILivePods>(sp => Pick<ILivePods, InMemoryLivePods, RedisLivePods>(sp));
        services.AddSingleton<IPodSignals>(sp => Pick<IPodSignals, InMemoryPodSignals, RedisPodSignals>(sp));
        services.AddHostedService<RedisLiveStateStarter>();
        return services;
    }

    private static TService Pick<TService, TInMemory, TRedis>(IServiceProvider services)
        where TService : class
        where TInMemory : class, TService
        where TRedis : class, TService
        => (StorageSettings.UsesRedis(services.GetRequiredService<IConfiguration>())
            ? ActivatorUtilities.GetServiceOrCreateInstance<TRedis>(services)
            : ActivatorUtilities.GetServiceOrCreateInstance<TInMemory>(services));
}
