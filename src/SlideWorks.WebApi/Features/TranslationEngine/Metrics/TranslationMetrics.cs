using System.Collections.Concurrent;
using System.Text.Json;
using Agoda.IoC.Core;

namespace SlideWorks.WebApi.Features.TranslationEngine.Metrics;

// The real ITranslationMetrics (SW-943 K6): each call is counted on the instruments, logged as one Information event
// (which reaches Seq) and, when it is Live, kept in the model's last-hour window. Record never throws. No text, ever (D18).
[RegisterSingleton(For = typeof(ITranslationMetrics))]
public sealed class TranslationMetrics(
    TranslationInstruments instruments,
    TimeProvider time,
    ILogger<TranslationMetrics> logger) : ITranslationMetrics
{
    private const string NO_MODEL = "none";
    private static readonly ModelWindow _empty = new(0, null, null);

    private readonly ConcurrentDictionary<string, LatencyWindow> _windows = new(StringComparer.Ordinal);

    public void Record(TranslationCallRecord record)
    {
        try
        {
            var model = record.ModelId ?? NO_MODEL;
            var pair = Pair(record.From, record.To);
            var outcome = CamelCase(record.Outcome);
            var source = CamelCase(record.Source);
            instruments.Add(model, pair, outcome, source, record.LatencyMs / 1000.0, record.TokensIn, record.TokensOut);
            if (record.Source == TranslationSource.Live)
            {
                _windows.GetOrAdd(model, _ => new LatencyWindow())
                    .Add(time.GetUtcNow(), record.LatencyMs, record.Outcome == Core.TranslationEngine.TranslationOutcome.Translated);
            }
            logger.LogInformation(
                "Translation {ModelId} {Pair} {Outcome} {Source} {LatencyMs} {TokensIn} {TokensOut}",
                model, pair, outcome, source, record.LatencyMs, record.TokensIn, record.TokensOut);
        }
        catch (Exception ex)
        {
            // The record is not part of the message: its fields are ids, counts and times, and the exception comes from the
            // instruments or the clock, never from the text.
            logger.LogWarning(ex, "Translation metrics could not record a call");
        }
    }

    public ModelWindow LastHour(string modelId)
        => _windows.TryGetValue(modelId, out var window) ? window.Read(time.GetUtcNow()) : _empty;

    private static string Pair(string from, string to)
        => string.CompareOrdinal(from, to) <= 0 ? $"{from}-{to}" : $"{to}-{from}";

    private static string CamelCase<T>(T value) where T : struct, Enum
        => JsonNamingPolicy.CamelCase.ConvertName(value.ToString());
}
