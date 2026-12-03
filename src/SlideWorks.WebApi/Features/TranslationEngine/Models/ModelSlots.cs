using System.Collections.Concurrent;
using Agoda.IoC.Core;

namespace SlideWorks.WebApi.Features.TranslationEngine.Models;

// Each model's Parallel slots (SW-943 K3): at most that many calls are in flight to a model at once, and the rest wait. A
// model's semaphore is made on first use with that model's Parallel, so a model added after startup (SW-1261) gets one too;
// an Id's Parallel never changes, because OpenRouter models can't be edited.
[RegisterSingleton]
public sealed class ModelSlots(TranslationModels models)
{
    private readonly ConcurrentDictionary<string, SemaphoreSlim> _slots = new(StringComparer.Ordinal);

    public Task WaitAsync(string modelId, CancellationToken cancellationToken) => SlotsOf(modelId).WaitAsync(cancellationToken);

    // Frees a slot WaitAsync took. It never consults the live list, so a model removed while a call was in flight still frees
    // its slot and the call's result isn't hidden.
    public void Release(string modelId) => _slots[modelId].Release();

    // How many of the model's slots are in use now; 0 for an unknown model.
    public int Busy(string modelId) =>
        models.Find(modelId) is { } model && _slots.TryGetValue(modelId, out var slots) ? model.Parallel - slots.CurrentCount : 0;

    private SemaphoreSlim SlotsOf(string modelId)
    {
        var parallel = (models.Find(modelId) ?? throw new KeyNotFoundException($"No translation model has the id \"{modelId}\".")).Parallel;
        return _slots.GetOrAdd(modelId, _ => new SemaphoreSlim(parallel, parallel));
    }
}
