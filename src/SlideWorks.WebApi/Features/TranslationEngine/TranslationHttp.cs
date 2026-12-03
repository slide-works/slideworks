using SlideWorks.WebApi.Features.TranslationEngine.OpenRouter;

namespace SlideWorks.WebApi.Features.TranslationEngine;

// The one named HttpClient for model calls and health checks (SW-943 K7). Its timeout is infinite: each caller cancels
// on TimeProvider (TimeoutMs for a call, 2 s for a health check). Tests swap its socket by name with FakeLlamaServer. The openrouter client is registered here too (OpenRouterHttp).
public static class TranslationHttp
{
    public const string CLIENT_NAME = "translation-models";

    public static IServiceCollection AddTranslationModelsClient(this IServiceCollection services)
    {
        services.AddHttpClient(CLIENT_NAME, client => client.Timeout = Timeout.InfiniteTimeSpan);
        services.AddHttpClient(OpenRouterHttp.CLIENT_NAME, client => client.Timeout = Timeout.InfiniteTimeSpan);
        return services;
    }
}
