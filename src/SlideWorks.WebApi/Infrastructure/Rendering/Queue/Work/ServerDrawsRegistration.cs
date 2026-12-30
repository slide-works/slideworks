using SlideWorks.WebApi.Features.Previews;

namespace SlideWorks.WebApi.Infrastructure.Rendering.Queue.Work;

// IServerDraws for the setting, decided when it is first resolved, and the workers that draw what the on side queues.
public static class ServerDrawsRegistration
{
    public static IServiceCollection AddServerDraws(this IServiceCollection services) =>
        services
            .AddScoped<DrawSteps>()
            .AddHostedService<DrawWorker>()
            .AddSingleton<IServerDraws>(provider => provider.GetRequiredService<ServerPreviews>().On
                ? ActivatorUtilities.CreateInstance<QueuedDraws>(provider)
                : new DirectDraws(provider.GetRequiredService<IRenderEngine>(), provider.GetRequiredService<IDraftEngine>()));
}
