using Agoda.IoC.Core;
using SlideWorks.Core.TranslationEngine;

namespace SlideWorks.WebApi.Features.TranslationEngine;

// The stand-in ITranslator: it follows K2 up to the route (detect, same language, resolve) but calls no model. A None
// route gives NotConfigured or Unreachable as K2 says; a routed pair also gives Unreachable, with the model it would
// have called. Each call but the same-language one is recorded once.
// TODO: replace with the engine that calls the resolved model through IModelCaller.
[RegisterSingleton(For = typeof(ITranslator))]
public sealed class RouterOnlyTranslator(
    ILanguageDetector detector,
    IEngineSettings settings,
    TranslationModelCatalogue catalogue,
    IModelHealth health,
    ITranslationMetrics metrics) : ITranslator
{
    public async Task<TranslationResult> TranslateAsync(TranslationRequest request, CancellationToken cancellationToken)
    {
        var from = request.DetectFrom ? detector.Detect(request.Text, request.From) : request.From;
        if (string.Equals(from, request.To, StringComparison.Ordinal))
        {
            return new TranslationResult(TranslationOutcome.Translated, request.Text, null, RouteKind.None, 0, 0, 0, false, 0, from);
        }
        var snapshot = await settings.CurrentAsync(cancellationToken);
        var models = catalogue.Models;
        var route = TranslationRouting.Resolve(from, request.To, new RoutingInputs(
            [.. models.Select(model => new RoutableModel(model.Id, model.Languages))],
            snapshot.DefaultModelId,
            snapshot.Overrides,
            models.Select(model => model.Id).Where(id => health.StatusOf(id).State == ModelHealthState.Down).ToHashSet(StringComparer.Ordinal)));
        var outcome = route is { Kind: RouteKind.None, Reason: RouteReason.NoModel } ? TranslationOutcome.NotConfigured : TranslationOutcome.Unreachable;
        metrics.Record(new TranslationCallRecord(route.ModelId, from, request.To, outcome, request.Source, 0, 0, 0));
        return new TranslationResult(outcome, null, route.ModelId, route.Kind, 0, 0, 0, false, 0, from);
    }
}
