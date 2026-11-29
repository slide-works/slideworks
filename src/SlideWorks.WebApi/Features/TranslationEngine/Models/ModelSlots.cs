using Agoda.IoC.Core;

namespace SlideWorks.WebApi.Features.TranslationEngine.Models;

// Each model's Parallel slots (SW-943 K3): at most that many calls are in flight to a model at once, and the rest wait.
[RegisterSingleton]
public sealed class ModelSlots(TranslationModelCatalogue catalogue)
{
    private readonly Dictionary<string, SemaphoreSlim> _slots = catalogue.Models
        .ToDictionary(model => model.Id, model => new SemaphoreSlim(model.Parallel, model.Parallel), StringComparer.Ordinal);

    public Task WaitAsync(string modelId, CancellationToken cancellationToken) => _slots[modelId].WaitAsync(cancellationToken);

    public void Release(string modelId) => _slots[modelId].Release();

    // How many of the model's slots are in use now; 0 for an unknown model.
    public int Busy(string modelId) =>
        catalogue.Find(modelId) is { } model && _slots.TryGetValue(modelId, out var slots) ? model.Parallel - slots.CurrentCount : 0;
}
