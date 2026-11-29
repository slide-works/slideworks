using Agoda.IoC.Core;

namespace SlideWorks.WebApi.Features.TranslationEngine.Admin;

// TODO: replaced by the real Try it service that checks the request and calls ITranslator (as live) or IModelCaller
// (forced); until then every try answers the admin-translations-try.json sample.
[RegisterPerRequest(For = typeof(ITryTranslation))]
public class TryTranslationStub : ITryTranslation
{
    public Task<TranslationTryResult> TryAsync(TryTranslationRequest request, CancellationToken cancellationToken)
        => Task.FromResult(TranslationEngineSamples.Read<TranslationTryResult>(TranslationEngineSamples.TRY));
}
