using Agoda.IoC.Core;
using SlideWorks.Core.Translations;
using SlideWorks.WebApi.Features.TranslationEngine.Admin;

namespace SlideWorks.WebApi.Features.TranslationEngine.Settings;

[RegisterPerRequest(For = typeof(IHostedModelRules))]
public sealed class HostedModelRules : IHostedModelRules
{
    private const int DEFAULT_TIMEOUT_MS = 3000;
    private const int DEFAULT_PARALLEL = 8;

    // TODO: the C4 refusals and the OpenRouter check replace this.
    public Task<ValidHostedModel> CheckAddAsync(AddOpenRouterModelRequest request, CancellationToken cancellationToken)
    {
        var requested = (request.Languages ?? []).Select(code => code.Trim()).ToHashSet(StringComparer.Ordinal);
        var languages = LanguageCatalogue.All.Select(language => language.Code).Where(requested.Contains).ToList();
        return Task.FromResult(new ValidHostedModel(
            (request.RemoteModel ?? "").Trim(),
            (request.DisplayName ?? "").Trim(),
            languages,
            request.TimeoutMs ?? DEFAULT_TIMEOUT_MS,
            request.Parallel ?? DEFAULT_PARALLEL,
            request.DenyDataCollection,
            request.ReasoningOff));
    }

    public void CheckRemove(string id)
    {
    }
}
