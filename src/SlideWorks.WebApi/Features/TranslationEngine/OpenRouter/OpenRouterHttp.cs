namespace SlideWorks.WebApi.Features.TranslationEngine.OpenRouter;

// The name of the one HttpClient for OpenRouter: the key check, the model list and chat calls. It is registered with an
// infinite timeout by TranslationHttp.AddTranslationModelsClient, since each caller cancels on TimeProvider. Tests swap
// its socket by name with FakeOpenRouter, so no host ever resolves openrouter.ai.
public static class OpenRouterHttp
{
    public const string CLIENT_NAME = "openrouter";
}
