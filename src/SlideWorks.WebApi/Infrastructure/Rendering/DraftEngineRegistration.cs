namespace SlideWorks.WebApi.Infrastructure.Rendering;

public static class DraftEngineRegistration
{
    public static IServiceCollection AddDraftEngine(this IServiceCollection services) =>
        services.AddSingleton<IDraftEngine, PlaywrightDraftEngine>();
}
