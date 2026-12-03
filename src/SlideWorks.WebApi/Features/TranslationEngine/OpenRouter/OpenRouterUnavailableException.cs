namespace SlideWorks.WebApi.Features.TranslationEngine.OpenRouter;

// OpenRouter didn't answer usably: no connection, no answer in time, a non-2xx status, or a body that isn't a model list.
public sealed class OpenRouterUnavailableException(string message, Exception? inner = null) : Exception(message, inner)
{
}
