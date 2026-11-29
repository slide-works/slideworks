using SlideWorks.Core.TranslationEngine;
using SlideWorks.WebApi.Features.TranslationEngine;

namespace SlideWorks.WebApi.Tests.Support.ApiOnly.TranslationEngine;

// IModelCaller for engine tests (SW-943 K3) that need no HTTP: settable per model and recording. A model with no result
// set answers Translated with "{text} [{to}]" and nothing else (no tokens, no latency), as FakeLlamaServer does when
// unscripted. SetResult fixes what a model answers; SetBusySlots what BusySlots says. Each call is kept in Calls and, as
// K3 asks of every caller, recorded once in the app's ITranslationMetrics. Add it with FakeModelCaller.AddTo. The app
// is shared by a fixture's tests, so each test uses model ids of its own or calls Reset.
public sealed class FakeModelCaller(ITranslationMetrics metrics) : IModelCaller
{
    private readonly Lock _gate = new();
    private readonly Dictionary<string, ModelCallResult> _results = new(StringComparer.Ordinal);
    private readonly Dictionary<string, int> _busySlots = new(StringComparer.Ordinal);
    private readonly List<(string ModelId, TranslationRequest Request)> _calls = [];

    public static void AddTo(IServiceCollection services)
        => services.AddSingleton<FakeModelCaller>().AddSingleton<IModelCaller>(provider => provider.GetRequiredService<FakeModelCaller>());

    public IReadOnlyList<(string ModelId, TranslationRequest Request)> Calls
    {
        get
        {
            lock (_gate)
            {
                return [.. _calls];
            }
        }
    }

    public void SetResult(string modelId, ModelCallResult result)
    {
        lock (_gate)
        {
            _results[modelId] = result;
        }
    }

    public void SetBusySlots(string modelId, int busy)
    {
        lock (_gate)
        {
            _busySlots[modelId] = busy;
        }
    }

    public void Reset()
    {
        lock (_gate)
        {
            _results.Clear();
            _busySlots.Clear();
            _calls.Clear();
        }
    }

    public Task<ModelCallResult> CallAsync(string modelId, TranslationRequest request, CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        ModelCallResult result;
        lock (_gate)
        {
            _calls.Add((modelId, request));
            result = _results.GetValueOrDefault(modelId)
                ?? new ModelCallResult(TranslationOutcome.Translated, $"{request.Text} [{request.To}]", 0, 0, 0, false, 0);
        }
        metrics.Record(new TranslationCallRecord(modelId, request.From, request.To, result.Outcome, request.Source, result.LatencyMs, result.TokensIn, result.TokensOut));
        return Task.FromResult(result);
    }

    public int BusySlots(string modelId)
    {
        lock (_gate)
        {
            return _busySlots.GetValueOrDefault(modelId);
        }
    }
}
