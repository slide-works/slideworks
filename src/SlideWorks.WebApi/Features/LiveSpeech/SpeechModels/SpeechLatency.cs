using SlideWorks.Core.TranslationEngine;

namespace SlideWorks.WebApi.Features.LiveSpeech.SpeechModels;

// One caption delivery with the speech-to-text facts of its line, the input of the latency table.
public sealed record SpeechDeliverySample(Guid LineId, string SttModelId, int SttMs, string? TranslateModelId, TranslationOutcome Outcome, int TranslateMs, int SendMs);

// The admin latency table (L5, D37): deliveries grouped by (speech model, translation model), computed in memory over the
// rows of the window. Lines counts distinct lines; the speech time is taken once per line, the translate and send times
// once per delivery. A group delivered as heard has no translation model and no translate times.
public static class SpeechLatency
{
    public static IReadOnlyList<AdminSpeechLatencyRow> Rows(IEnumerable<SpeechDeliverySample> samples)
        => samples
            .GroupBy(s => (s.SttModelId, s.TranslateModelId))
            .Select(Row)
            .OrderByDescending(r => r.Lines)
            .ThenBy(r => r.SttModelId, StringComparer.Ordinal)
            .ThenBy(r => r.TranslateModelId, StringComparer.Ordinal)
            .ToList();

    private static AdminSpeechLatencyRow Row(IGrouping<(string SttModelId, string? TranslateModelId), SpeechDeliverySample> group)
    {
        var deliveries = group.ToList();
        var lines = deliveries.DistinctBy(d => d.LineId).ToList();
        var translated = group.Key.TranslateModelId is null ? [] : deliveries.Select(d => d.TranslateMs).ToList();
        var notTranslated = deliveries.Count(d => d.Outcome != TranslationOutcome.Translated);
        return new AdminSpeechLatencyRow(
            group.Key.SttModelId,
            group.Key.TranslateModelId,
            lines.Count,
            Percentile(lines.Select(l => l.SttMs).ToList(), 50),
            Percentile(translated, 50),
            Percentile(translated, 95),
            Percentile(deliveries.Select(d => d.SendMs).ToList(), 50),
            Percentile(deliveries.Select(d => d.SendMs).ToList(), 95),
            (int)Math.Round(100.0 * notTranslated / deliveries.Count, MidpointRounding.AwayFromZero));
    }

    // Nearest rank; null for no values.
    private static int? Percentile(List<int> values, int percent)
    {
        if (values.Count == 0)
        {
            return null;
        }
        values.Sort();
        var rank = (int)Math.Ceiling(percent / 100.0 * values.Count);
        return values[Math.Max(rank, 1) - 1];
    }
}
