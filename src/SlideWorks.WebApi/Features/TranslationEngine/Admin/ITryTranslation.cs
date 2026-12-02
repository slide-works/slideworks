namespace SlideWorks.WebApi.Features.TranslationEngine.Admin;

// Try it (K9): one translation as a live sentence would get it, or forced onto the picked model. Refuses with
// BadRequestException carrying K9's exact message; a model that can't do the pair is a 200 with outcome notSupported.
public interface ITryTranslation
{
    Task<TranslationTryResult> TryAsync(TryTranslationRequest request, CancellationToken cancellationToken);
}
