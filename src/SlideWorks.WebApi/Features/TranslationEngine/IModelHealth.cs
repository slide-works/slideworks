namespace SlideWorks.WebApi.Features.TranslationEngine;

// What the last health check said about a model (SW-943 K7). Unknown until a check has answered, and routing treats
// Unknown as up. Only Features/TranslationEngine/ may inject it (TranslationEngineSeamGuardTests).
public interface IModelHealth
{
    ModelHealthStatus StatusOf(string modelId);
}
