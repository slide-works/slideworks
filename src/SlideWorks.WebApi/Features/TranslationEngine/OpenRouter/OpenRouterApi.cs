namespace SlideWorks.WebApi.Features.TranslationEngine.OpenRouter;

// OpenRouter's addresses (SW-1261 C3).
public static class OpenRouterApi
{
    public const string SITE = "https://openrouter.ai/api";
    public const string BASE = SITE + "/v1";
    public const string KEY_URL = BASE + "/key";
    public const string MODELS_URL = BASE + "/models";
    public const string CHAT_URL = BASE + "/chat/completions";
}
