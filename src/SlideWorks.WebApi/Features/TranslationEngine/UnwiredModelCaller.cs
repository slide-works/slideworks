using Agoda.IoC.Core;
using SlideWorks.Core.TranslationEngine;

namespace SlideWorks.WebApi.Features.TranslationEngine;

// The stand-in IModelCaller: no model is called, so every call is Unreachable, recorded once as K3 asks.
// TODO: replace with the caller that waits for a slot, builds the adapter's prompt and posts it to the model.
[RegisterSingleton(For = typeof(IModelCaller))]
public sealed class UnwiredModelCaller(ITranslationMetrics metrics) : IModelCaller
{
    public Task<ModelCallResult> CallAsync(string modelId, TranslationRequest request, CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        metrics.Record(new TranslationCallRecord(modelId, request.From, request.To, TranslationOutcome.Unreachable, request.Source, 0, 0, 0));
        return Task.FromResult(new ModelCallResult(TranslationOutcome.Unreachable, null, 0, 0, 0, false, 0));
    }

    public int BusySlots(string modelId) => 0;
}
