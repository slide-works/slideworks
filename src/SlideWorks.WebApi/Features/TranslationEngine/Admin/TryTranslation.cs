using Agoda.IoC.Core;
using SlideWorks.Core.TranslationEngine;
using SlideWorks.Core.Translations;
using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Features.TranslationEngine.Admin;

// Try it (K9). Every refusal is a BadRequestException worded as K11 says, checked in the order K9 lists them. With no
// ModelId the text goes through ITranslator as a live sentence would, counted as Source = Try; with one, straight to
// that model through IModelCaller, so Via is Forced. A model that can't do the pair answers NotSupported with a 200.
// No slide glossary is sent from here, so the context is empty. The text is never logged or stored (D18).
[RegisterPerRequest(For = typeof(ITryTranslation))]
public class TryTranslation(ITranslator translator, IModelCaller modelCaller, TranslationModelCatalogue catalogue) : ITryTranslation
{
    private const int MAX_TEXT_LENGTH = 500;

    public async Task<TranslationTryResult> TryAsync(TryTranslationRequest request, CancellationToken cancellationToken)
    {
        var text = request.Text ?? "";
        var from = request.From ?? "";
        var to = request.To ?? "";
        if (string.IsNullOrWhiteSpace(text))
        {
            throw new BadRequestException("Type some text to translate.");
        }
        if (text.Length > MAX_TEXT_LENGTH)
        {
            throw new BadRequestException("Keep it under 500 characters.");
        }
        if (string.Equals(from, to, StringComparison.Ordinal))
        {
            throw new BadRequestException("Pick two different languages.");
        }
        var unsupported = new[] { from, to }.FirstOrDefault(code => LanguageCatalogue.Find(code) == null);
        if (unsupported != null)
        {
            throw new BadRequestException($"{unsupported} isn't a supported language.");
        }
        if (request.ModelId != null && catalogue.Find(request.ModelId) == null)
        {
            throw new BadRequestException("That model isn't in the server config.");
        }

        if (request.ModelId == null)
        {
            var live = await translator.TranslateAsync(
                new TranslationRequest(text, from, to, TranslationContext.None, TranslationSource.Try), cancellationToken);
            return new TranslationTryResult(
                live.Outcome, live.Text, live.ModelId, live.Via, live.LatencyMs, live.TokensIn, live.TokensOut, live.GlossarySent, live.SlotWaitMs);
        }

        var forced = await modelCaller.CallAsync(
            request.ModelId, new TranslationRequest(text, from, to, TranslationContext.None, TranslationSource.Try), cancellationToken);
        return new TranslationTryResult(
            forced.Outcome, forced.Text, request.ModelId, RouteKind.Forced, forced.LatencyMs, forced.TokensIn, forced.TokensOut, forced.GlossarySent, forced.SlotWaitMs);
    }
}
