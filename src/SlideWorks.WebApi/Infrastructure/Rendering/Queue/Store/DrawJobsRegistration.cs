namespace SlideWorks.WebApi.Infrastructure.Rendering.Queue.Store;

// The Postgres store of the drawing queue and this node's listener. Neither touches the database while server previews are
// off: the store connects when first used, and the listener checks the setting when it starts.
public static class DrawJobsRegistration
{
    public static IServiceCollection AddDrawJobs(this IServiceCollection services) =>
        services
            .AddSingleton<DrawSignals>()
            .AddHostedService(provider => provider.GetRequiredService<DrawSignals>())
            .AddSingleton<IDrawJobs, DrawJobs>();
}
