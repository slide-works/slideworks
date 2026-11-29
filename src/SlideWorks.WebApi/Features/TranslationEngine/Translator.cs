using Agoda.IoC.Core;
using SlideWorks.Core.TranslationEngine;

namespace SlideWorks.WebApi.Features.TranslationEngine;

// The engine's ITranslator (SW-943 K2, D20, D21). It finds the source (the detector's answer when DetectFrom is set,
// otherwise From), returns a same-language request unchanged, reads the settings and health afresh for every call, and
// resolves the pair with TranslationRouting. A route with no model is recorded once here and answers NotConfigured or
// Unreachable; any other route is one IModelCaller call, which records itself, and is never retried on another model.
// The text is never logged (D18).
[RegisterSingleton]
public sealed class Translator(
    ILanguageDetector detector,
    IEngineSettings settings,
    TranslationModelCatalogue catalogue,
    IModelHealth health,
    IModelCaller caller,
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
        if (route.Kind == RouteKind.None || route.ModelId == null)
        {
            var outcome = route.Reason == RouteReason.NoModel ? TranslationOutcome.NotConfigured : TranslationOutcome.Unreachable;
            metrics.Record(new TranslationCallRecord(route.ModelId, from, request.To, outcome, request.Source, 0, 0, 0));
            return new TranslationResult(outcome, null, route.ModelId, RouteKind.None, 0, 0, 0, false, 0, from);
        }
        var called = await caller.CallAsync(route.ModelId, request with { From = from, DetectFrom = false }, cancellationToken);
        return new TranslationResult(
            called.Outcome,
            called.Outcome == TranslationOutcome.Translated ? called.Text : null,
            route.ModelId,
            route.Kind,
            called.LatencyMs,
            called.TokensIn,
            called.TokensOut,
            called.GlossarySent,
            called.SlotWaitMs,
            from);
    }
}
