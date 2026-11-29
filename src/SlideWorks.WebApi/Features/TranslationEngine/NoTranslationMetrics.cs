using Agoda.IoC.Core;

namespace SlideWorks.WebApi.Features.TranslationEngine;

// The stand-in ITranslationMetrics: it keeps nothing, so every model's last hour is empty.
// TODO: replace with the metrics that count each call (System.Diagnostics.Metrics, Seq and the in-memory last hour).
[RegisterSingleton(For = typeof(ITranslationMetrics))]
public sealed class NoTranslationMetrics : ITranslationMetrics
{
    private static readonly ModelWindow _empty = new(0, null, null);

    public void Record(TranslationCallRecord record)
    {
        // Nothing is kept yet.
    }

    public ModelWindow LastHour(string modelId) => _empty;
}
