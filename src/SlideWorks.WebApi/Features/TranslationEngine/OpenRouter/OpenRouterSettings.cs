using Agoda.IoC.Core;

namespace SlideWorks.WebApi.Features.TranslationEngine.OpenRouter;

// The one OpenRouter key every OpenRouter model is billed to, read from Translation:OpenRouter:ApiKey when first resolved
// (environment form Translation__OpenRouter__ApiKey). A blank or whitespace value counts as not set. The key is sent only
// as the Authorization header and is never printed, logged or returned, so this class has no ToString of its own.
[RegisterSingleton]
public sealed class OpenRouterSettings
{
    public const string CONFIG_KEY = "Translation:OpenRouter:ApiKey";
    public const string ENV_NAME = "Translation__OpenRouter__ApiKey";

    public OpenRouterSettings(IConfiguration configuration)
    {
        var key = configuration[CONFIG_KEY]?.Trim();
        ApiKey = string.IsNullOrEmpty(key) ? null : key;
    }

    public string? ApiKey { get; }

    public bool KeySet => ApiKey != null;
}
