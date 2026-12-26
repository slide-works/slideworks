using System.Globalization;
using System.Text;

namespace SlideWorks.LoadTest;

// One presenter's action and the reads it brought. A read that never came counts in the percentiles at its full wait.
public sealed record StepResult(
    string Action,
    int Round,
    int Status,
    double RequestMs,
    int Expected,
    int Read,
    int Failed,
    int Missing,
    double? HeardP95Ms,
    double? ReadP50Ms,
    double? ReadP95Ms,
    double? ReadMaxMs,
    double? DoneP95Ms,
    double? BytesAverage,
    int BytesMax,
    HostCounters? Host)
{
    // Status when the app gave none in time.
    public const int NO_RESPONSE = 0;

    // The tool's own CPU time over the action and its reads, and the longest its 100 ms timer was late (ToolLoad).
    public double ToolCpuMs { get; init; }

    public double ToolLateMs { get; init; }

    public string Name => $"{Action} (round {Round})";

    public static StepResult From(string action, int round, int status, double requestMs, IReadOnlyList<PhoneRead?> reads, double timeoutMs, HostCounters? host)
    {
        var got = reads.OfType<PhoneRead>().Where(r => r.Ok).ToList();
        var missing = reads.Count(r => r is null);
        var ms = got.Select(r => r.ReadMs).Concat(Enumerable.Repeat(timeoutMs, missing)).ToList();
        return new StepResult(
            action,
            round,
            status,
            requestMs,
            reads.Count,
            got.Count,
            reads.Count - got.Count - missing,
            missing,
            Percentile.Of([.. got.Select(r => r.HeardMs)], 95),
            Percentile.Of(ms, 50),
            Percentile.Of(ms, 95),
            ms.Count == 0 ? null : ms.Max(),
            Percentile.Of([.. got.Select(r => r.DoneMs)], 95),
            got.Count == 0 ? null : got.Average(r => r.Bytes),
            got.Count == 0 ? 0 : got.Max(r => r.Bytes),
            host);
    }

    public string Lines()
    {
        var text = new StringBuilder();
        text.AppendLine(CultureInfo.InvariantCulture, $"{Name,-18} request {Status} in {RequestMs:F0} ms; {Read} of {Expected} reads, {Failed} failed, {Missing} missing");
        if (Expected > 0)
        {
            text.AppendLine(CultureInfo.InvariantCulture, $"  read ms          p50 {ReadP50Ms:F0}   p95 {ReadP95Ms:F0}   max {ReadMaxMs:F0};   heard p95 {HeardP95Ms:F0}, done p95 {DoneP95Ms:F0} (from the action)");
            text.AppendLine(CultureInfo.InvariantCulture, $"  view bytes       average {BytesAverage:F0}   max {BytesMax}");
        }
        text.AppendLine(CultureInfo.InvariantCulture, $"  tool             CPU {ToolCpuMs:F0} ms; its 100 ms timer was late by at most {ToolLateMs:F0} ms");
        if (Host is { } h)
        {
            text.AppendLine(CultureInfo.InvariantCulture, $"  host             {h.DbCommands} db commands, {h.DbMs:F0} ms + {h.DbReadMs:F0} ms reading rows; CPU {h.CpuMs:F0} ms; allocated {h.AllocatedMb:F0} MB; memory {h.MemoryBeforeMb:F0} to {h.MemoryPeakMb:F0} MB");
        }
        return text.ToString();
    }
}
