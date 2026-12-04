namespace SlideWorks.WebApi.Features.TranslationEngine;

// Sent through IPodSignals after an OpenRouter model is added or removed (SW-1261 C8): every pod, the sender included,
// reloads the rows into TranslationModels. It carries nothing (its JSON is {}); a pod that misses it catches up at its next
// health poll. Publish Instance.
public sealed record HostedModelsChanged
{
    public static readonly HostedModelsChanged Instance = new();
}
