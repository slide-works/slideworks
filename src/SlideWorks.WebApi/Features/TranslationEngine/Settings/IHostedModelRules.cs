using SlideWorks.WebApi.Features.TranslationEngine.Admin;

namespace SlideWorks.WebApi.Features.TranslationEngine.Settings;

// The refusals for adding and removing an OpenRouter model (SW-1261 C4). The commands call these first and never repeat a rule.
public interface IHostedModelRules
{
    // Checks an add request and answers its trimmed, ordered values.
    Task<ValidHostedModel> CheckAddAsync(AddOpenRouterModelRequest request, CancellationToken cancellationToken);

    // Checks a remove request.
    void CheckRemove(string id);
}
