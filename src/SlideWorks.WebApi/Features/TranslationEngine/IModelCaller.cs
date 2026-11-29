namespace SlideWorks.WebApi.Features.TranslationEngine;

// Calls one named model (SW-943 K3). An unknown id gives NotConfigured and a pair outside the model's Languages gives
// NotSupported; otherwise it waits for one of the model's Parallel slots, the adapter builds the chat request and it is
// POSTed to {Endpoint}/v1/chat/completions through the translation-models client. One TimeoutMs (on TimeProvider) covers
// the slot wait and the call, and its expiry gives TimedOut; a connection failure, a non-2xx answer or empty content
// gives Unreachable. Only the caller's own cancellation throws (OperationCanceledException). Every call, refusals
// included, is recorded once in ITranslationMetrics. BusySlots is how many of the model's slots are in use now. Only
// Features/TranslationEngine/ may inject it (TranslationEngineSeamGuardTests).
public interface IModelCaller
{
    Task<ModelCallResult> CallAsync(string modelId, TranslationRequest request, CancellationToken cancellationToken);

    int BusySlots(string modelId);
}
