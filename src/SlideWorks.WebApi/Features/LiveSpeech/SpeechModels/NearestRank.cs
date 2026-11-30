namespace SlideWorks.WebApi.Features.LiveSpeech.SpeechModels;

// Nearest-rank percentile shared by the admin latency and cleanup tables.
internal static class NearestRank
{
    // Null for no values. Sorts the list in place.
    public static int? Percentile(List<int> values, int percent)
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
