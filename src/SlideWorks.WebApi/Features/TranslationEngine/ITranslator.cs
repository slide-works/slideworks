namespace SlideWorks.WebApi.Features.TranslationEngine;

// The engine's one public call (SW-943 K2). Step 0: with DetectFrom, the source is ILanguageDetector.Detect(Text, From),
// otherwise From. Then: a same-language request comes back unchanged as Translated, with no model call and no metric
// (D20); otherwise the settings, models and health are read, the pair is resolved (TranslationRouting), a None route
// gives NotConfigured (NoModel) or Unreachable (ModelDown) and is recorded once, and anything else is one IModelCaller
// call to the resolved model, never retried on another. It never throws for a model failure, only
// OperationCanceledException when the token is cancelled. Callers word anything but Translated as "not translated".
public interface ITranslator
{
    Task<TranslationResult> TranslateAsync(TranslationRequest request, CancellationToken cancellationToken);
}
