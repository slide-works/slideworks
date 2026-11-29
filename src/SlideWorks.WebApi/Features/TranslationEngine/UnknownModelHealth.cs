using Agoda.IoC.Core;
using SlideWorks.Core.TranslationEngine;

namespace SlideWorks.WebApi.Features.TranslationEngine;

// The stand-in IModelHealth: no model has been checked, so every model is Unknown, which routing treats as up.
// TODO: replace with the health poller that checks each model's /health every 30 seconds.
[RegisterSingleton(For = typeof(IModelHealth))]
public sealed class UnknownModelHealth : IModelHealth
{
    private static readonly ModelHealthStatus _unknown = new(ModelHealthState.Unknown, null);

    public ModelHealthStatus StatusOf(string modelId) => _unknown;
}
