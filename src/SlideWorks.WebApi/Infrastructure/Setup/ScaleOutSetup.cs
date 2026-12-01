using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.StackExchangeRedis;
using Microsoft.Extensions.Options;
using SlideWorks.WebApi.Realtime.LiveState;

namespace SlideWorks.WebApi.Infrastructure.Setup;

// Registrations that depend on which provider the settings select (C8). Called after Agoda.IoC, so these win. Which
// provider is decided when a service is resolved, from IConfiguration, never here. Later tasks append one statement each
// to AddScaleOut and touch nothing else in this file.
public static class ScaleOutSetup
{
    public static IServiceCollection AddScaleOut(this IServiceCollection services)
    {
        services.AddSingleton<RedisConnection>();
        // SignalR: the backplane on its own prefixed connection when Redis is set, else in-process groups (C4).
        services.AddSingleton<IConfigureOptions<RedisOptions>, SharedRedisOptions>();
        services.AddSingleton(typeof(HubLifetimeManager<>), typeof(ScaleOutHubLifetimeManager<>));
        Features.Blobs.BlobStoreServices.Add(services);
        LiveStateServices.Add(services);
        return services;
    }

    // Hands the backplane the process's prefixed backplane multiplexer instead of letting it open its own.
    private sealed class SharedRedisOptions(RedisConnection connection) : IConfigureOptions<RedisOptions>
    {
        public void Configure(RedisOptions options)
            => options.ConnectionFactory = async _ => await connection.ConnectBackplaneAsync();
    }
}
