using SlideWorks.Core.TranslationEngine;
using SlideWorks.WebApi.Features.TranslationEngine;

namespace SlideWorks.WebApi.Tests.Support.ApiOnly.TranslationEngine;

// IModelHealth for tests (SW-943 K7): settable per model and recording. A model with no status set is Unknown (which
// routing treats as up); Set fixes one model's status. Every model asked about is kept in Asked, in order. Add it with
// FakeModelHealth.AddTo. The app is shared by a fixture's tests, so each test uses model ids of its own or calls Reset.
public sealed class FakeModelHealth : IModelHealth
{
    public static readonly ModelHealthStatus Unknown = new(ModelHealthState.Unknown, null);

    private readonly Lock _gate = new();
    private readonly Dictionary<string, ModelHealthStatus> _statuses = new(StringComparer.Ordinal);
    private readonly List<string> _asked = [];
    private OpenRouterKeyCheck _openRouterKey = OpenRouterKeyCheck.NotChecked;

    public static void AddTo(IServiceCollection services)
        => services.AddSingleton<FakeModelHealth>().AddSingleton<IModelHealth>(provider => provider.GetRequiredService<FakeModelHealth>());

    public IReadOnlyList<string> Asked
    {
        get
        {
            lock (_gate)
            {
                return [.. _asked];
            }
        }
    }

    public void Set(string modelId, ModelHealthStatus status)
    {
        lock (_gate)
        {
            _statuses[modelId] = status;
        }
    }

    public OpenRouterKeyCheck OpenRouterKey
    {
        get
        {
            lock (_gate)
            {
                return _openRouterKey;
            }
        }
    }

    public void SetOpenRouterKey(OpenRouterKeyCheck check)
    {
        lock (_gate)
        {
            _openRouterKey = check;
        }
    }

    public void Reset()
    {
        lock (_gate)
        {
            _openRouterKey = OpenRouterKeyCheck.NotChecked;
            _statuses.Clear();
            _asked.Clear();
        }
    }

    public ModelHealthStatus StatusOf(string modelId)
    {
        lock (_gate)
        {
            _asked.Add(modelId);
            return _statuses.GetValueOrDefault(modelId, Unknown);
        }
    }
}
