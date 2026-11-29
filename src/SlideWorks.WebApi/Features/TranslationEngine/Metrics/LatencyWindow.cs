namespace SlideWorks.WebApi.Features.TranslationEngine.Metrics;

// One model's calls in the last 60 minutes (SW-943 K6), in memory. Add keeps every Live call (Calls counts them all) and the
// latency of the Translated ones; the percentiles are nearest-rank over those. Calls older than an hour are dropped on every
// Add and every read, so it holds at most an hour of calls.
internal sealed class LatencyWindow
{
    public static readonly TimeSpan SPAN = TimeSpan.FromMinutes(60);

    private readonly Lock _gate = new();
    private readonly Queue<(DateTimeOffset At, int? TranslatedMs)> _calls = new();

    public void Add(DateTimeOffset now, int latencyMs, bool translated)
    {
        lock (_gate)
        {
            Prune(now);
            _calls.Enqueue((now, translated ? latencyMs : null));
        }
    }

    public ModelWindow Read(DateTimeOffset now)
    {
        int[] translated;
        int calls;
        lock (_gate)
        {
            Prune(now);
            calls = _calls.Count;
            translated = [.. _calls.Where(call => call.TranslatedMs.HasValue).Select(call => call.TranslatedMs!.Value).Order()];
        }
        return translated.Length == 0
            ? new ModelWindow(calls, null, null)
            : new ModelWindow(calls, Percentile(translated, 0.50), Percentile(translated, 0.95));
    }

    private void Prune(DateTimeOffset now)
    {
        while (_calls.Count > 0 && now - _calls.Peek().At >= SPAN)
        {
            _calls.Dequeue();
        }
    }

    private static int Percentile(int[] sorted, double fraction)
        => sorted[Math.Max(1, (int)Math.Ceiling(fraction * sorted.Length)) - 1];
}
