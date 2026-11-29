using SlideWorks.WebApi.Features.TranslationEngine;

namespace SlideWorks.WebApi.Features.LiveSpeech.SpeechModels;

// The admin cleanup table (C7): lines grouped by cleanup model, each line counted once, over lines whose cleanup outcome is
// set and not Off. Cleaned is Cleaned, Dropped is Empty, Fallback is TimedOut plus Failed; Unchanged counts as a line only.
public static class SpeechCleanup
{
    public static IReadOnlyList<AdminCleanupRow> Rows(IEnumerable<CleanupSample> samples)
        => samples
            .Where(s => s.Outcome != CleanupOutcome.Off)
            .GroupBy(s => s.ModelId)
            .Select(Row)
            .OrderByDescending(r => r.Lines)
            .ThenBy(r => r.ModelId, StringComparer.Ordinal)
            .ToList();

    private static AdminCleanupRow Row(IGrouping<string, CleanupSample> group)
    {
        var lines = group.ToList();
        var ms = lines.Select(l => l.Ms).ToList();
        return new AdminCleanupRow(
            group.Key,
            lines.Count,
            Percentile(ms, 50),
            Percentile(ms, 95),
            Percent(lines.Count(l => l.Outcome == CleanupOutcome.Cleaned), lines.Count),
            Percent(lines.Count(l => l.Outcome == CleanupOutcome.Empty), lines.Count),
            Percent(lines.Count(l => l.Outcome is CleanupOutcome.TimedOut or CleanupOutcome.Failed), lines.Count));
    }

    private static int Percent(int part, int whole)
        => whole == 0 ? 0 : (int)Math.Round(100.0 * part / whole, MidpointRounding.AwayFromZero);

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

// One line's cleanup facts, the input of the cleanup table.
public sealed record CleanupSample(string ModelId, CleanupOutcome Outcome, int Ms);
