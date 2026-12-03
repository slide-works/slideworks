using SlideWorks.WebApi.Features.TranslationEngine.Admin;

namespace SlideWorks.WebApi.Features.TranslationEngine.Settings;

// Adds and removes the OpenRouter models an admin manages (SW-1261 C4). Each answers with the refreshed view.
public interface IHostedModelCommands
{
    Task<AdminTranslationsView> AddAsync(AddOpenRouterModelRequest request, CancellationToken cancellationToken);

    // Soft-deletes the live row (sets RemovedAt).
    Task<AdminTranslationsView> RemoveAsync(string id, CancellationToken cancellationToken);
}
