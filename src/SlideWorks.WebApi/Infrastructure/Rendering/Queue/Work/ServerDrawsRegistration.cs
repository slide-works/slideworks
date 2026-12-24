using SlideWorks.WebApi.Features.Previews;

namespace SlideWorks.WebApi.Infrastructure.Rendering.Queue.Work;

// IServerDraws for the setting, decided when it is first resolved.
public static class ServerDrawsRegistration
{
    public static IServiceCollection AddServerDraws(this IServiceCollection services) =>
        services.AddSingleton<IServerDraws>(provider =>
        {
            var engine = provider.GetRequiredService<IRenderEngine>();
            return provider.GetRequiredService<ServerPreviews>().On ? new QueuedDraws(engine) : new DirectDraws(engine);
        });
}
