using System.Globalization;

namespace SlideWorks.LoadTest;

// The pollControl messages one presenter's screen received. PerSecond and KbPerSecond are over the answer windows only. Lag
// is how long after the first screen to get a message this one got it, by the message's seq; Missed are the messages another
// screen got and this one had not when the run ended.
public sealed record ScreenResult(string Name, int Messages, double? BytesAverage, int BytesMax, double PerSecond, double KbPerSecond, double? LagP95Ms, double? LagMaxMs, int Missed)
{
    public sealed record Message(long Seq, int Bytes, long At);

    public static IReadOnlyList<ScreenResult> From(IReadOnlyList<(string Name, IReadOnlyList<Message> Messages)> screens, IReadOnlyList<(long From, long To)> answering, long ticksPerSecond)
    {
        var firstSeen = screens.SelectMany(s => s.Messages).GroupBy(m => m.Seq).ToDictionary(g => g.Key, g => g.Min(m => m.At));
        var seconds = answering.Sum(w => (w.To - w.From) / (double)ticksPerSecond);
        return [.. screens.Select(screen =>
        {
            var messages = screen.Messages;
            var inside = messages.Where(m => answering.Any(w => m.At >= w.From && m.At <= w.To)).ToList();
            var lags = messages.Select(m => (m.At - firstSeen[m.Seq]) * 1000d / ticksPerSecond).ToList();
            return new ScreenResult(
                screen.Name,
                messages.Count,
                messages.Count == 0 ? null : messages.Average(m => m.Bytes),
                messages.Count == 0 ? 0 : messages.Max(m => m.Bytes),
                seconds > 0 ? inside.Count / seconds : 0,
                seconds > 0 ? inside.Sum(m => (long)m.Bytes) / 1000d / seconds : 0,
                Percentile.Of(lags, 95),
                lags.Count == 0 ? null : lags.Max(),
                firstSeen.Count - messages.Select(m => m.Seq).Distinct().Count());
        })];
    }

    public string Line() => string.Create(CultureInfo.InvariantCulture,
        $"{Name,-12} pollControl x{Messages}, average {BytesAverage:F0} bytes, max {BytesMax}; {PerSecond:F1}/s and {KbPerSecond:F0} kB/s while answering; behind p95 {LagP95Ms:F0} ms, max {LagMaxMs:F0} ms, missed {Missed}");
}
