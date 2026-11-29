using SlideWorks.WebApi.Features.TranslationEngine;

namespace SlideWorks.WebApi.Tests.Support.ApiOnly.TranslationEngine;

// ITranslationMetrics for tests (SW-943 K6): recording and settable. Every Record is kept in Records, in order; LastHour
// answers what SetLastHour fixed for the model, at first no calls and no percentiles. Add it with
// FakeTranslationMetrics.AddTo. The app is shared by a fixture's tests, so each test reads only its own model ids'
// records (RecordsFor) or calls Reset.
public sealed class FakeTranslationMetrics : ITranslationMetrics
{
    public static readonly ModelWindow Empty = new(0, null, null);

    private readonly Lock _gate = new();
    private readonly List<TranslationCallRecord> _records = [];
    private readonly Dictionary<string, ModelWindow> _windows = new(StringComparer.Ordinal);

    public static void AddTo(IServiceCollection services)
        => services.AddSingleton<FakeTranslationMetrics>().AddSingleton<ITranslationMetrics>(provider => provider.GetRequiredService<FakeTranslationMetrics>());

    public IReadOnlyList<TranslationCallRecord> Records
    {
        get
        {
            lock (_gate)
            {
                return [.. _records];
            }
        }
    }

    // The records for one model id; null gives the records with no model.
    public IReadOnlyList<TranslationCallRecord> RecordsFor(string? modelId)
    {
        lock (_gate)
        {
            return [.. _records.Where(record => string.Equals(record.ModelId, modelId, StringComparison.Ordinal))];
        }
    }

    public void SetLastHour(string modelId, ModelWindow window)
    {
        lock (_gate)
        {
            _windows[modelId] = window;
        }
    }

    public void Reset()
    {
        lock (_gate)
        {
            _records.Clear();
            _windows.Clear();
        }
    }

    public void Record(TranslationCallRecord record)
    {
        lock (_gate)
        {
            _records.Add(record);
        }
    }

    public ModelWindow LastHour(string modelId)
    {
        lock (_gate)
        {
            return _windows.GetValueOrDefault(modelId, Empty);
        }
    }
}
